import { createHash } from "node:crypto";
import { extractPassportText } from "../content/passport-import.js";
import { parseBulkCsv } from "./csv-import.js";
import {
  inspectSafeZipFile,
  PASSPORT_ZIP_LIMITS,
  streamSafeZipFiles,
  validateSafeZipEntryName,
  type SafeZipEntry,
} from "./zip-safety.js";

const MANIFEST_PATH = "manifest.csv";
const MANIFEST_MAX_BYTES = 1_000_000;

export interface PassportArchiveManifestItem {
  sourceId: string;
  filePath: string;
  documentType: "PDF" | "DOCX";
}

export interface PassportArchiveInspection {
  items: readonly PassportArchiveManifestItem[];
  files: readonly SafeZipEntry[];
  propertyCount: number;
}

export type PassportArchiveDocumentResult =
  | {
      status: "READY";
      sourceId: string;
      filePath: string;
      documentType: "PDF" | "DOCX";
      sha256: string;
      text: string;
    }
  | {
      status: "NEEDS_REVIEW";
      sourceId: string;
      filePath: string;
      documentType: "PDF" | "DOCX";
      sha256: string;
      issue: "passport_text_extraction_failed";
      message: string;
    };

function parseManifest(bytes: Buffer): PassportArchiveManifestItem[] {
  const text = bytes.toString("utf8");
  if (text.includes("\uFFFD")) throw new Error("ZIP manifest is not valid UTF-8");
  const parsed = parseBulkCsv(text, {
    maxBytes: MANIFEST_MAX_BYTES,
    maxRows: 9_000,
    maxColumns: 16,
    maxCellCharacters: 2_000,
  });
  const required = ["source_id", "file_path", "document_type"];
  for (const header of required) {
    if (!parsed.headers.includes(header)) {
      throw new Error(`ZIP manifest is missing required column: ${header}`);
    }
  }
  if (parsed.rows.length === 0) throw new Error("ZIP manifest contains no passport records");

  const sourceIds = new Set<string>();
  const filePaths = new Set<string>();
  return parsed.rows.map((row) => {
    if (row.issues.length > 0) {
      throw new Error(`ZIP manifest row ${row.rowNumber} is invalid: ${row.issues[0]?.message ?? "invalid row"}`);
    }
    const sourceId = row.values.source_id?.trim() ?? "";
    const filePath = row.values.file_path?.trim() ?? "";
    const documentType = row.values.document_type?.trim().toUpperCase();
    if (!sourceId) throw new Error(`ZIP manifest row ${row.rowNumber} has no source_id`);
    if (sourceIds.has(sourceId)) throw new Error(`ZIP manifest contains duplicate source_id: ${sourceId}`);
    sourceIds.add(sourceId);
    if (!filePath || filePath === MANIFEST_PATH) {
      throw new Error(`ZIP manifest row ${row.rowNumber} has an invalid file_path`);
    }
    const safePath = validateSafeZipEntryName(filePath);
    if (safePath.isDirectory || safePath.normalizedPath !== filePath.normalize("NFC")) {
      throw new Error(`ZIP manifest row ${row.rowNumber} has an unsafe file_path`);
    }
    const pathKey = safePath.normalizedPath.toLocaleLowerCase("en-US");
    if (filePaths.has(pathKey)) throw new Error(`ZIP manifest contains duplicate file_path: ${filePath}`);
    filePaths.add(pathKey);

    if (documentType !== "PDF" && documentType !== "DOCX") {
      throw new Error(`ZIP manifest row ${row.rowNumber} has unsupported document_type`);
    }
    const extension = filePath.toLowerCase().split(".").pop();
    if ((documentType === "PDF" && extension !== "pdf")
      || (documentType === "DOCX" && extension !== "docx")) {
      throw new Error(`ZIP manifest document_type does not match file extension: ${filePath}`);
    }
    return { sourceId, filePath: safePath.normalizedPath, documentType };
  });
}

/**
 * Inspect a manifest-driven ZIP of text passports. Files are never extracted to disk.
 * Exactly one PDF/DOCX passport per source_id is accepted in this initial contract.
 */
export async function inspectPassportArchive(filePath: string): Promise<PassportArchiveInspection> {
  const archive = await inspectSafeZipFile(
    filePath,
    PASSPORT_ZIP_LIMITS,
    [MANIFEST_PATH],
    MANIFEST_MAX_BYTES,
  );
  const manifestBytes = archive.captured.get(MANIFEST_PATH);
  if (!manifestBytes) throw new Error('ZIP archive must contain a root-level "manifest.csv"');
  const items = parseManifest(manifestBytes);
  const entryByPath = new Map(archive.entries.map((entry) => [entry.fileName, entry]));
  const referenced = new Set(items.map((item) => item.filePath));

  for (const item of items) {
    const entry = entryByPath.get(item.filePath);
    if (!entry || entry.isDirectory) {
      throw new Error(`ZIP manifest references a missing file: ${item.filePath}`);
    }
    if (entry.uncompressedBytes < 1 || entry.uncompressedBytes > 10 * 1024 * 1024) {
      throw new Error(`Passport file size is outside the supported range: ${item.filePath}`);
    }
  }

  for (const entry of archive.entries) {
    if (entry.isDirectory) continue;
    if (entry.fileName !== MANIFEST_PATH && !referenced.has(entry.fileName)) {
      throw new Error(`ZIP contains an unreferenced file: ${entry.fileName}`);
    }
  }

  return {
    items,
    files: archive.entries,
    propertyCount: items.length,
  };
}

/**
 * Stream documents one at a time and reuse the existing DOCX/PDF text extractor.
 * Extraction failures are isolated to the affected property; no facts are auto-approved.
 */
export async function* readPassportArchiveDocuments(
  filePath: string,
): AsyncGenerator<PassportArchiveDocumentResult> {
  const inspection = await inspectPassportArchive(filePath);
  const byPath = new Map(inspection.items.map((item) => [item.filePath, item]));
  const wantedPaths = new Set(byPath.keys());

  for await (const { entry, bytes } of streamSafeZipFiles(
    filePath,
    wantedPaths,
    PASSPORT_ZIP_LIMITS,
  )) {
    const item = byPath.get(entry.fileName);
    if (!item) throw new Error(`Unexpected ZIP document: ${entry.fileName}`);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const expectedSignature = item.documentType === "PDF"
      ? bytes.subarray(0, 5).toString("ascii") === "%PDF-"
      : bytes.subarray(0, 4).toString("binary") === "PK\u0003\u0004";
    if (!expectedSignature) {
      yield {
        status: "NEEDS_REVIEW",
        sourceId: item.sourceId,
        filePath: item.filePath,
        documentType: item.documentType,
        sha256,
        issue: "passport_text_extraction_failed",
        message: "File signature does not match the manifest document type",
      };
      continue;
    }

    try {
      const mimeType = item.documentType === "PDF"
        ? "application/pdf"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      const text = await extractPassportText(item.filePath, mimeType, bytes);
      yield {
        status: "READY",
        sourceId: item.sourceId,
        filePath: item.filePath,
        documentType: item.documentType,
        sha256,
        text,
      };
    } catch (error) {
      yield {
        status: "NEEDS_REVIEW",
        sourceId: item.sourceId,
        filePath: item.filePath,
        documentType: item.documentType,
        sha256,
        issue: "passport_text_extraction_failed",
        message: error instanceof Error ? error.message : "Unknown passport extraction error",
      };
    }
  }
}
