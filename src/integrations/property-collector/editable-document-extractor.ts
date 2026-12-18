import { createHash } from "node:crypto";
import { Worker } from "node:worker_threads";
import type {
  PassportEvidence,
  PassportSourceArtifact,
} from "../../domain/property-passport.js";
import { inspectDocxZip } from "./docx-zip-guard.js";

export type EditableDocumentBlockType =
  | "HEADING"
  | "PARAGRAPH"
  | "LIST_ITEM"
  | "TABLE"
  | "HYPERLINK";

export interface EditableDocumentBlock {
  type: EditableDocumentBlockType;
  index: number;
  locator: string;
  text?: string;
  level?: number;
  target?: string;
  parentBlockIndex?: number;
  tableIndex?: number;
  rows?: string[][];
  cells?: Array<{
    rowIndex: number;
    columnIndex: number;
    text: string;
    locator: string;
    evidenceId?: string;
  }>;
  evidenceId?: string;
}

export interface EditableDocumentExtraction {
  status: "EXTRACTED" | "REVIEW_REQUIRED" | "REJECTED";
  artifact: PassportSourceArtifact;
  upload: {
    fileName: string;
    uploadedBy: string;
  };
  blocks: EditableDocumentBlock[];
  evidence: PassportEvidence[];
  warnings: string[];
  issues: Array<{ code: string; message: string }>;
  rawArtifact: { artifactId: string; content: Uint8Array };
}

export interface EditableDocumentExtractionOptions {
  artifactId: string;
  sourceId: string;
  fileName: string;
  uploadedBy: string;
  capturedAt: string;
  bytes: Uint8Array;
  createId: (kind: "evidence") => string;
  url?: string;
  storageRef?: string;
  maxBytes?: number;
  maxBlocks?: number;
  maxTextCharacters?: number;
  timeoutMs?: number;
}

interface WorkerResult {
  ok: boolean;
  blocks?: EditableDocumentBlock[];
  warnings?: string[];
  error?: string;
}

const DOCX_MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_BLOCKS = 10_000;
const DEFAULT_MAX_TEXT_CHARACTERS = 300_000;
const DEFAULT_TIMEOUT_MS = 10_000;

function createArtifact(options: EditableDocumentExtractionOptions): PassportSourceArtifact {
  if (!options.artifactId.trim() || !options.sourceId.trim()) {
    throw new Error("Document artifact and source IDs are required.");
  }
  if (Boolean(options.url) === Boolean(options.storageRef)) {
    throw new Error("A document artifact must have exactly one public URL or internal storage reference.");
  }
  return {
    id: options.artifactId,
    sourceId: options.sourceId,
    ...(options.url ? { url: options.url } : {}),
    ...(options.storageRef ? { storageRef: options.storageRef } : {}),
    mediaType: DOCX_MEDIA_TYPE,
    sha256: createHash("sha256").update(options.bytes).digest("hex"),
    byteSize: options.bytes.byteLength,
    capturedAt: options.capturedAt,
  };
}

function rejected(
  artifact: PassportSourceArtifact,
  options: EditableDocumentExtractionOptions,
  code: string,
  message: string,
): EditableDocumentExtraction {
  return {
    status: "REJECTED",
    artifact,
    upload: { fileName: options.fileName, uploadedBy: options.uploadedBy },
    blocks: [],
    evidence: [],
    warnings: [],
    issues: [{ code, message }],
    rawArtifact: { artifactId: options.artifactId, content: options.bytes },
  };
}

function runIsolatedDocxParser(bytes: Uint8Array, timeoutMs: number): Promise<WorkerResult> {
  const worker = new Worker(new URL("./docx-extraction-worker.js", import.meta.url), {
    workerData: { bytes: Buffer.from(bytes) },
    resourceLimits: {
      maxOldGenerationSizeMb: 128,
      maxYoungGenerationSizeMb: 32,
      stackSizeMb: 4,
    },
  });

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      callback();
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      void worker.terminate().finally(() => reject(new Error("DOCX_PARSE_TIMEOUT")));
    }, timeoutMs);

    worker.once("message", (message: WorkerResult) => finish(() => resolve(message)));
    worker.once("error", (error) => finish(() => reject(error)));
    worker.once("exit", (code) => {
      if (code !== 0) finish(() => reject(new Error(`DOCX parser worker exited with code ${code}.`)));
      else finish(() => reject(new Error("DOCX parser worker exited without a result.")));
    });
  });
}

/**
 * Converts a bounded, preflighted DOCX buffer into ordered semantic blocks.
 * Raw HTML is never returned or rendered; only allowlisted text, tables and
 * HTTP(S) links are projected from Mammoth's HTML into application data.
 */
export async function extractEditableDocument(
  options: EditableDocumentExtractionOptions,
): Promise<EditableDocumentExtraction> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxBlocks = options.maxBlocks ?? DEFAULT_MAX_BLOCKS;
  const maxTextCharacters = options.maxTextCharacters ?? DEFAULT_MAX_TEXT_CHARACTERS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  for (const [name, value] of Object.entries({ maxBytes, maxBlocks, maxTextCharacters, timeoutMs })) {
    if (!Number.isSafeInteger(value) || value < 1) {
      throw new Error(`Editable document ${name} must be a positive safe integer.`);
    }
  }
  if (!options.fileName.trim() || !options.uploadedBy.trim()) {
    throw new Error("Document filename and uploading operator are required.");
  }

  const artifact = createArtifact(options);
  if (options.bytes.byteLength < 1 || options.bytes.byteLength > maxBytes) {
    return rejected(
      artifact,
      options,
      "FILE_SIZE_LIMIT",
      `DOCX input must not exceed ${maxBytes} bytes.`,
    );
  }

  try {
    inspectDocxZip(options.bytes, { maxInputBytes: maxBytes });
  } catch (error) {
    return rejected(
      artifact,
      options,
      "INVALID_DOCX_ARCHIVE",
      error instanceof Error ? error.message : "DOCX archive failed preflight validation.",
    );
  }

  let parsed: WorkerResult;
  try {
    parsed = await runIsolatedDocxParser(options.bytes, timeoutMs);
  } catch (error) {
    const timedOut = error instanceof Error && error.message === "DOCX_PARSE_TIMEOUT";
    return rejected(
      artifact,
      options,
      timedOut ? "PARSER_TIMEOUT" : "PARSER_FAILED",
      timedOut
        ? `DOCX parsing exceeded the ${timeoutMs}ms execution limit.`
        : `DOCX parser failed: ${error instanceof Error ? error.message.slice(0, 240) : "unknown error"}`,
    );
  }

  if (!parsed.ok || !parsed.blocks) {
    return rejected(
      artifact,
      options,
      "PARSER_FAILED",
      `DOCX parser failed: ${(parsed.error ?? "no parser output").slice(0, 240)}`,
    );
  }

  const blocks = parsed.blocks;
  const textCharacters = blocks.reduce((sum, block) => {
    if (block.type === "TABLE") {
      return sum + (block.cells ?? []).reduce((cellSum, cell) => cellSum + cell.text.length, 0);
    }
    return sum + (block.text?.length ?? 0);
  }, 0);
  if (blocks.length > maxBlocks || textCharacters > maxTextCharacters) {
    return rejected(
      artifact,
      options,
      "OUTPUT_LIMIT",
      `DOCX output exceeded the ${maxBlocks}-block or ${maxTextCharacters}-character limit.`,
    );
  }

  const evidence: PassportEvidence[] = [];
  const sourcedBlocks = blocks.map((block) => {
    if (block.type === "TABLE") {
      const cells = (block.cells ?? []).map((cell) => {
        const evidenceId = options.createId("evidence");
        evidence.push({
          id: evidenceId,
          sourceId: options.sourceId,
          artifactId: options.artifactId,
          locatorKind: "TABLE_CELL",
          locator: cell.locator,
          ...(cell.text ? { excerpt: cell.text.slice(0, 1_200) } : {}),
        });
        return { ...cell, evidenceId };
      });
      return { ...block, cells };
    }

    const evidenceId = options.createId("evidence");
    evidence.push({
      id: evidenceId,
      sourceId: options.sourceId,
      artifactId: options.artifactId,
      locatorKind: "TEXT_EXCERPT",
      locator: block.locator,
      ...(block.text ? { excerpt: block.text.slice(0, 1_200) } : {}),
    });
    return { ...block, evidenceId };
  });

  const warnings = (parsed.warnings ?? []).slice(0, 100);
  if (sourcedBlocks.length === 0) warnings.push("No supported text blocks were found in this DOCX.");
  return {
    status: warnings.length > 0 ? "REVIEW_REQUIRED" : "EXTRACTED",
    artifact,
    upload: { fileName: options.fileName, uploadedBy: options.uploadedBy },
    blocks: sourcedBlocks,
    evidence,
    warnings,
    issues: [],
    rawArtifact: { artifactId: options.artifactId, content: options.bytes },
  };
}
