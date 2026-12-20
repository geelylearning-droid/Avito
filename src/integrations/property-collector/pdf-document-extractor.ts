import { Worker } from "node:worker_threads";
import type { EditableDocumentBlock, EditableDocumentExtraction } from "./docx-document-extractor.js";

interface PdfTextItem {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
interface PdfWorkerResult {
  ok: boolean;
  pages?: Array<{ pageNumber: number; items: PdfTextItem[] }>;
  error?: string;
}
export interface PdfExtractionOptions {
  maxBytes?: number;
  maxPages?: number;
  timeoutMs?: number;
}
export interface PdfDocumentExtraction extends Omit<EditableDocumentExtraction, "format"> {
  format: "PDF";
  diagnostics: EditableDocumentExtraction["diagnostics"] & {
    pageCount: number;
    textItemCount: number;
    pagesWithoutText: number[];
  };
}

const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;
const DEFAULT_MAX_PAGES = 100;
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_BLOCKS = 10_000;
const MAX_TEXT_CHARACTERS = 300_000;
const MAX_TEXT_ITEMS = 30_000;

function runIsolatedParser(bytes: Uint8Array, timeoutMs: number, maxPages: number): Promise<PdfWorkerResult> {
  const worker = new Worker(new URL("./pdf-extraction-worker.js", import.meta.url), {
    workerData: { bytes: Buffer.from(bytes), maxPages },
    resourceLimits: { maxOldGenerationSizeMb: 160, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 },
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
      finish(() => {
        void worker.terminate().finally(() => reject(new Error("PDF_PARSE_TIMEOUT")));
      });
    }, timeoutMs);
    worker.once("message", (message: PdfWorkerResult) => finish(() => resolve(message)));
    worker.once("error", (error) => finish(() => reject(error)));
    worker.once("exit", (code) => {
      if (code !== 0) finish(() => reject(new Error(`PDF parser worker exited with code ${code}.`)));
      else finish(() => reject(new Error("PDF parser worker exited without a result.")));
    });
  });
}

function buildBlocks(pages: NonNullable<PdfWorkerResult["pages"]>): {
  blocks: EditableDocumentBlock[];
  textItemCount: number;
  pagesWithoutText: number[];
} {
  const blocks: EditableDocumentBlock[] = [];
  let textItemCount = 0;
  const pagesWithoutText: number[] = [];
  for (const page of pages) {
    const items = page.items
      .filter((item) => item.text.trim())
      .sort((a, b) => Math.abs(b.y - a.y) > 2.5 ? b.y - a.y : a.x - b.x);
    textItemCount += items.length;
    if (items.length === 0) {
      pagesWithoutText.push(page.pageNumber);
      continue;
    }

    const lines: Array<{ y: number; items: PdfTextItem[] }> = [];
    for (const item of items) {
      const line = lines.find((candidate) => Math.abs(candidate.y - item.y) <= 2.5);
      if (line) line.items.push(item);
      else lines.push({ y: item.y, items: [item] });
    }
    lines.sort((a, b) => b.y - a.y);
    lines.forEach((line, lineIndex) => {
      line.items.sort((a, b) => a.x - b.x);
      const locator = `page[${page.pageNumber}]/line[${lineIndex}]`;
      const cells: PdfTextItem[][] = [];
      for (const item of line.items) {
        const previous = cells[cells.length - 1];
        const last = previous?.[previous.length - 1];
        if (last && item.x - (last.x + last.width) <= 24) previous!.push(item);
        else cells.push([item]);
      }
      if (cells.length > 1) {
        blocks.push({
          kind: "TABLE",
          locator: `page[${page.pageNumber}]/row[${lineIndex}]`,
          rows: [{
            rowIndex: 0,
            cells: cells.map((cell, cellIndex) => ({
              rowIndex: 0,
              cellIndex,
              text: cell.map((item) => item.text).join(" ").trim(),
              locator: `${locator}/cell[${cellIndex}]`,
            })),
          }],
        });
      } else {
        blocks.push({
          kind: "PARAGRAPH",
          locator,
          text: line.items.map((item) => item.text).join(" ").replace(/\\s+/g, " ").trim(),
        });
      }
    });
  }
  return { blocks, textItemCount, pagesWithoutText };
}

/**
 * Extracts text from a bounded PDF in an isolated worker. It does not render,
 * execute PDF scripting, fetch external resources, or perform OCR.
 */
export async function extractPdfDocument(
  input: Uint8Array,
  options: PdfExtractionOptions = {},
): Promise<PdfDocumentExtraction> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxPages = options.maxPages ?? DEFAULT_MAX_PAGES;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 25 * 1024 * 1024) {
    throw new Error("maxBytes must be an integer from 1 byte to 25 MiB.");
  }
  if (!Number.isSafeInteger(maxPages) || maxPages < 1 || maxPages > 500) {
    throw new Error("maxPages must be an integer from 1 to 500.");
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
    throw new Error("timeoutMs must be an integer from 1 to 60000.");
  }
  if (input.byteLength < 5 || input.byteLength > maxBytes) {
    throw new Error("PDF input is empty or exceeds the configured byte limit.");
  }
  if (Buffer.from(input.subarray(0, 5)).toString("ascii") !== "%PDF-") {
    throw new Error("PDF input must begin with the %PDF- signature.");
  }

  const parsed = await runIsolatedParser(input, timeoutMs, maxPages);
  if (!parsed.ok) throw new Error(parsed.error ?? "PDF parser failed.");
  const pages = parsed.pages ?? [];
  const built = buildBlocks(pages);
  const characters = built.blocks.reduce((sum, block) => sum + (block.text?.length ??
    (block.rows ?? []).reduce((rowSum, row) => rowSum + row.cells.reduce((cellSum, cell) => cellSum + cell.text.length, 0), 0)), 0);
  if (built.blocks.length > MAX_BLOCKS || built.textItemCount > MAX_TEXT_ITEMS || characters > MAX_TEXT_CHARACTERS) {
    throw new Error("PDF extraction exceeded the configured block, item or text output limit.");
  }
  const tables = built.blocks.filter((block) => block.kind === "TABLE");
  const rows = tables.flatMap((table) => table.rows ?? []);
  const warnings: string[] = [];
  if (built.pagesWithoutText.length > 0) {
    warnings.push(`Pages without an extractable text layer: ${built.pagesWithoutText.join(", ")}. OCR is not enabled.`);
  }
  if (built.blocks.length === 0) warnings.push("No text layer was found. This PDF may contain scanned pages and require OCR.");
  return {
    format: "PDF",
    blocks: built.blocks,
    warnings,
    diagnostics: {
      blockCount: built.blocks.length,
      tableCount: tables.length,
      rowCount: rows.length,
      cellCount: rows.reduce((total, row) => total + row.cells.length, 0),
      hyperlinkCount: 0,
      pageCount: pages.length,
      textItemCount: built.textItemCount,
      pagesWithoutText: built.pagesWithoutText,
    },
  };
}
