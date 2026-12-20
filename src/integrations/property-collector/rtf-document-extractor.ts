import { Worker } from "node:worker_threads";
import type {
  EditableDocumentBlock,
  EditableDocumentExtraction,
  EditableDocumentTableRow,
} from "./docx-document-extractor.js";

interface RtfParserStyleBlock {
  text?: unknown;
  part?: unknown;
}

export interface RtfParserDocument {
  body?: unknown;
}

interface RtfWorkerResult {
  ok: boolean;
  document?: RtfParserDocument;
  error?: string;
}

export interface RtfExtractionOptions {
  maxBytes?: number;
  timeoutMs?: number;
}

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_BLOCKS = 10_000;
const MAX_TEXT_CHARACTERS = 300_000;

function isBodyPart(part: unknown): boolean {
  return part === undefined || part === null || part === "Body";
}

function countControlWord(source: string, word: string): number {
  return source.match(new RegExp("\\\\" + word + "(?![A-Za-z])", "g"))?.length ?? 0;
}

/**
 * Normalizes parser output into evidence-addressable paragraphs and table cells.
 * The upstream parser emits cell separators as tabs and row/paragraph breaks as
 * newlines. Since a literal tab is indistinguishable from a cell separator,
 * tabbed lines are represented as tables and reported as a normalization warning.
 */
export function normalizeRtfParserDocument(
  document: RtfParserDocument,
  sourceBytes: Uint8Array,
): EditableDocumentExtraction {
  if (!Array.isArray(document.body)) {
    throw new Error("RTF parser returned an invalid document body.");
  }

  const body = (document.body as RtfParserStyleBlock[])
    .filter((block) => isBodyPart(block?.part))
    .map((block) => typeof block?.text === "string" ? block.text : "")
    .join("");

  if (body.length > MAX_TEXT_CHARACTERS) {
    throw new Error("RTF extraction exceeded the configured text output limit.");
  }

  const source = Buffer.from(sourceBytes).toString("latin1");
  const warnings: string[] = [];
  const blocks: EditableDocumentBlock[] = [];
  let paragraphIndex = 0;
  let tableIndex = 0;
  let tableRows: EditableDocumentTableRow[] = [];
  let tableCellCount = 0;
  let tableRowCount = 0;

  const flushTable = (): void => {
    if (tableRows.length === 0) return;
    blocks.push({
      kind: "TABLE",
      locator: "table[" + tableIndex + "]",
      rows: tableRows,
    });
    tableIndex += 1;
    tableRows = [];
  };

  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.includes("\t")) {
      const rowIndex = tableRows.length;
      const cells = line.split("\t").map((value, cellIndex) => ({
        rowIndex,
        cellIndex,
        text: value.trim(),
        locator: "table[" + tableIndex + "]/row[" + rowIndex + "]/cell[" + cellIndex + "]",
      }));
      tableCellCount += cells.length;
      tableRowCount += 1;
      tableRows.push({ rowIndex, cells });
      continue;
    }

    flushTable();
    blocks.push({
      kind: "PARAGRAPH",
      locator: "paragraph[" + paragraphIndex++ + "]",
      text: line,
    });
  }
  flushTable();

  if (countControlWord(source, "row") > tableRowCount) {
    warnings.push("Some RTF table rows did not expose cell separators and were retained as paragraphs; inspect the original document.");
  }
  if (countControlWord(source, "trowd") > tableRowCount) {
    warnings.push("The number of declared RTF table rows differs from the extracted rows; review table structure before mapping.");
  }
  if (/HYPERLINK/i.test(source)) {
    warnings.push("RTF hyperlink fields are not emitted as navigable links; their visible text remains in the extracted paragraphs.");
  }
  if (body.length > 0 && blocks.length === 0) {
    warnings.push("No supported body text or table blocks were extracted.");
  }
  if (blocks.length > MAX_BLOCKS) {
    throw new Error("RTF extraction exceeded the configured block limit.");
  }
  if (body.includes("\t")) {
    warnings.push("Tabbed lines are interpreted as table rows; literal tabbed paragraphs may require manual review.");
  }

  return {
    format: "RTF",
    blocks,
    warnings,
    diagnostics: {
      blockCount: blocks.length,
      tableCount: blocks.filter((block) => block.kind === "TABLE").length,
      rowCount: tableRowCount,
      cellCount: tableCellCount,
      hyperlinkCount: 0,
    },
  };
}

function runIsolatedParser(bytes: Uint8Array, timeoutMs: number): Promise<RtfWorkerResult> {
  const worker = new Worker(new URL("./rtf-extraction-worker.js", import.meta.url), {
    workerData: { bytes: Buffer.from(bytes) },
    resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 },
  });
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      void worker.terminate().finally(() => reject(new Error("RTF_PARSE_TIMEOUT")));
    }, timeoutMs);
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      callback();
    };
    worker.once("message", (message: RtfWorkerResult) => finish(() => resolve(message)));
    worker.once("error", (error) => finish(() => reject(error)));
    worker.once("exit", (code) => {
      if (code !== 0) finish(() => reject(new Error("RTF parser worker exited with code " + code + ".")));
      else finish(() => reject(new Error("RTF parser worker exited without a result.")));
    });
  });
}

/** Extracts RTF bytes in an isolated worker and returns normalized evidence locators. */
export async function extractRtfDocument(
  input: Uint8Array,
  options: RtfExtractionOptions = {},
): Promise<EditableDocumentExtraction> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 25 * 1024 * 1024) {
    throw new Error("maxBytes must be an integer from 1 byte to 25 MiB.");
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
    throw new Error("timeoutMs must be an integer from 1 to 60000.");
  }
  if (input.byteLength === 0 || input.byteLength > maxBytes) {
    throw new Error("RTF input is empty or exceeds the configured byte limit.");
  }
  const header = Buffer.from(input.subarray(0, Math.min(input.byteLength, 64))).toString("latin1").trimStart();
  if (!header.startsWith("{\\rtf")) {
    throw new Error("RTF input must begin with a valid RTF document header.");
  }

  const result = await runIsolatedParser(input, timeoutMs);
  if (!result.ok || !result.document) {
    throw new Error(result.error ?? "RTF parser failed.");
  }
  return normalizeRtfParserDocument(result.document, input);
}
