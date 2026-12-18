import { createHash } from "node:crypto";
import { PDFParse } from "pdf-parse";
import type {
  PassportEvidence,
  PassportSourceArtifact,
} from "../../domain/property-passport.js";

export type PdfExtractionStatus =
  | "EXTRACTED"
  | "OCR_REQUIRED"
  | "REVIEW_REQUIRED"
  | "REJECTED";

export interface PdfExtractionIssue {
  code:
    | "INVALID_PDF"
    | "FILE_TOO_LARGE"
    | "PAGE_LIMIT_EXCEEDED"
    | "PARSE_TIMEOUT"
    | "PARSE_FAILED"
    | "NO_TEXT_LAYER"
    | "TEXT_OUTPUT_LIMIT"
    | "TABLE_EXTRACTION_FAILED";
  message: string;
}

export interface PdfPageText {
  pageNumber: number;
  text: string;
  evidenceId: string;
}

export interface PdfTableCandidate {
  pageNumber: number;
  tableIndex: number;
  rows: string[][];
  evidenceId: string;
  /** Parser-detected table layout is heuristic and may omit or mis-group cells. */
  confidence: "UNVERIFIED_CANDIDATE";
}

export interface PdfDocumentExtraction {
  status: PdfExtractionStatus;
  artifact: PassportSourceArtifact;
  pageCount: number | null;
  pages: PdfPageText[];
  tables: PdfTableCandidate[];
  evidence: PassportEvidence[];
  issues: PdfExtractionIssue[];
}

export interface PdfDocumentExtractionOptions {
  artifactId: string;
  sourceId: string;
  capturedAt: string;
  bytes: Uint8Array;
  createId: (kind: "evidence") => string;
  url?: string;
  storageRef?: string;
  maxBytes?: number;
  maxPages?: number;
  maxTextCharacters?: number;
  maxTableCells?: number;
  timeoutMs?: number;
}

interface PdfParser {
  getInfo(): Promise<{ total: number }>;
  getText(options?: { first?: number }): Promise<{
    total: number;
    pages: Array<{ num: number; text: string }>;
  }>;
  getTable(options?: { first?: number }): Promise<{
    total: number;
    pages: Array<{ num: number; tables: string[][][] }>;
  }>;
  destroy(): Promise<void>;
}

const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;
const DEFAULT_MAX_PAGES = 50;
const DEFAULT_MAX_TEXT_CHARACTERS = 300_000;
const DEFAULT_MAX_TABLE_CELLS = 10_000;
const DEFAULT_TIMEOUT_MS = 15_000;
const PDF_MAGIC = Buffer.from("%PDF-");

function hasPdfMagic(bytes: Uint8Array): boolean {
  return bytes.byteLength >= PDF_MAGIC.byteLength &&
    Buffer.from(bytes.subarray(0, PDF_MAGIC.byteLength)).equals(PDF_MAGIC);
}

function excerpt(value: string, limit = 1_200): string {
  return value.trim().slice(0, limit);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 240) : "Unknown PDF parser error.";
}

function createArtifact(options: PdfDocumentExtractionOptions): PassportSourceArtifact {
  if (!options.artifactId.trim() || !options.sourceId.trim()) {
    throw new Error("PDF artifact and source IDs are required.");
  }
  if (Boolean(options.url) === Boolean(options.storageRef)) {
    throw new Error("A PDF artifact must have exactly one public URL or internal storage reference.");
  }
  return {
    id: options.artifactId,
    sourceId: options.sourceId,
    ...(options.url ? { url: options.url } : {}),
    ...(options.storageRef ? { storageRef: options.storageRef } : {}),
    mediaType: "application/pdf",
    sha256: createHash("sha256").update(options.bytes).digest("hex"),
    byteSize: options.bytes.byteLength,
    capturedAt: options.capturedAt,
  };
}

function rejected(
  artifact: PassportSourceArtifact,
  code: PdfExtractionIssue["code"],
  message: string,
  pageCount: number | null = null,
): PdfDocumentExtraction {
  return {
    status: "REJECTED",
    artifact,
    pageCount,
    pages: [],
    tables: [],
    evidence: [],
    issues: [{ code, message }],
  };
}

/**
 * Parses already-acquired PDF bytes only. This adapter never fetches URLs,
 * supplies credentials/passwords, runs OCR, or promotes extracted facts.
 * Every page/table result is evidence for manager review, not a verified fact.
 */
export async function extractPdfDocument(
  options: PdfDocumentExtractionOptions,
): Promise<PdfDocumentExtraction> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxPages = options.maxPages ?? DEFAULT_MAX_PAGES;
  const maxTextCharacters = options.maxTextCharacters ?? DEFAULT_MAX_TEXT_CHARACTERS;
  const maxTableCells = options.maxTableCells ?? DEFAULT_MAX_TABLE_CELLS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  for (const [name, value] of Object.entries({
    maxBytes,
    maxPages,
    maxTextCharacters,
    maxTableCells,
    timeoutMs,
  })) {
    if (!Number.isSafeInteger(value) || value < 1) {
      throw new Error(`PDF extraction ${name} must be a positive safe integer.`);
    }
  }

  const artifact = createArtifact(options);
  if (options.bytes.byteLength < 1 || !hasPdfMagic(options.bytes)) {
    return rejected(artifact, "INVALID_PDF", "The supplied bytes do not have a PDF file signature.");
  }
  if (options.bytes.byteLength > maxBytes) {
    return rejected(artifact, "FILE_TOO_LARGE", `PDF exceeds the ${maxBytes}-byte input limit.`);
  }

  const parser: PdfParser = new PDFParse({
    data: new Uint8Array(options.bytes),
    isEvalSupported: false,
    stopAtErrors: true,
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;

  try {
    const operation = async (): Promise<PdfDocumentExtraction> => {
      const info = await parser.getInfo();
      if (!Number.isSafeInteger(info.total) || info.total < 1) {
        return rejected(artifact, "PARSE_FAILED", "PDF parser returned an invalid page count.");
      }
      if (info.total > maxPages) {
        return rejected(
          artifact,
          "PAGE_LIMIT_EXCEEDED",
          `PDF has ${info.total} pages; the configured limit is ${maxPages}.`,
          info.total,
        );
      }

      const textResult = await parser.getText({ first: maxPages });
      const pageText = textResult.pages.map((page) => ({
        pageNumber: page.num,
        text: page.text,
      }));
      const totalTextCharacters = pageText.reduce((sum, page) => sum + page.text.length, 0);
      if (totalTextCharacters > maxTextCharacters) {
        return rejected(
          artifact,
          "TEXT_OUTPUT_LIMIT",
          `Extracted text exceeds the ${maxTextCharacters}-character output limit.`,
          info.total,
        );
      }

      if (pageText.every((page) => page.text.trim().length === 0)) {
        return {
          status: "OCR_REQUIRED",
          artifact,
          pageCount: info.total,
          pages: [],
          tables: [],
          evidence: [],
          issues: [{
            code: "NO_TEXT_LAYER",
            message: "No selectable text was found. OCR is not enabled; manager review or a separately approved OCR path is required.",
          }],
        };
      }

      const pages: PdfPageText[] = [];
      const evidence: PassportEvidence[] = [];
      for (const page of pageText) {
        const evidenceId = options.createId("evidence");
        pages.push({ ...page, evidenceId });
        evidence.push({
          id: evidenceId,
          sourceId: options.sourceId,
          artifactId: options.artifactId,
          locatorKind: "PDF_PAGE",
          locator: `page:${page.pageNumber}`,
          excerpt: excerpt(page.text),
        });
      }

      const tables: PdfTableCandidate[] = [];
      const issues: PdfExtractionIssue[] = [];
      try {
        const tableResult = await parser.getTable({ first: maxPages });
        let cellCount = 0;
        for (const page of tableResult.pages) {
          for (let tableIndex = 0; tableIndex < page.tables.length; tableIndex += 1) {
            const rows = page.tables[tableIndex] ?? [];
            cellCount += rows.reduce((sum, row) => sum + row.length, 0);
            if (cellCount > maxTableCells) {
              issues.push({
                code: "TEXT_OUTPUT_LIMIT",
                message: `Detected table cells exceed the ${maxTableCells}-cell output limit; remaining tables were omitted.`,
              });
              break;
            }
            if (rows.length === 0) continue;
            const evidenceId = options.createId("evidence");
            tables.push({
              pageNumber: page.num,
              tableIndex,
              rows,
              evidenceId,
              confidence: "UNVERIFIED_CANDIDATE",
            });
            evidence.push({
              id: evidenceId,
              sourceId: options.sourceId,
              artifactId: options.artifactId,
              locatorKind: "TABLE_CELL",
              locator: `page:${page.num}/table:${tableIndex}`,
              excerpt: excerpt(rows.map((row) => row.join(" | ")).join("\n")),
            });
          }
          if (cellCount > maxTableCells) break;
        }
      } catch (error) {
        issues.push({
          code: "TABLE_EXTRACTION_FAILED",
          message: `Text was extracted, but heuristic table detection needs review: ${errorText(error)}`,
        });
      }

      return {
        status: issues.length > 0 ? "REVIEW_REQUIRED" : "EXTRACTED",
        artifact,
        pageCount: info.total,
        pages,
        tables,
        evidence,
        issues,
      };
    };

    const timeout = new Promise<PdfDocumentExtraction>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        void parser.destroy();
        reject(new Error("PDF_PARSE_TIMEOUT"));
      }, timeoutMs);
    });

    try {
      return await Promise.race([operation(), timeout]);
    } catch (error) {
      if (timedOut) {
        return rejected(artifact, "PARSE_TIMEOUT", `PDF parsing exceeded the ${timeoutMs}ms time limit.`);
      }
      return rejected(artifact, "PARSE_FAILED", `PDF parsing failed: ${errorText(error)}`);
    }
  } finally {
    if (timer) clearTimeout(timer);
    await parser.destroy();
  }
}
