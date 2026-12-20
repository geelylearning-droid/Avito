import { Worker } from "node:worker_threads";
import { parseFragment } from "parse5";
import { inspectDocxZip } from "./docx-zip-guard.js";

export type EditableDocumentBlockKind = "HEADING" | "PARAGRAPH" | "LIST_ITEM" | "TABLE" | "HYPERLINK";

export interface EditableDocumentTableCell {
  rowIndex: number;
  cellIndex: number;
  text: string;
  locator: string;
}

export interface EditableDocumentTableRow {
  rowIndex: number;
  cells: EditableDocumentTableCell[];
}

export interface EditableDocumentBlock {
  kind: EditableDocumentBlockKind;
  locator: string;
  text?: string;
  level?: number;
  href?: string;
  rows?: EditableDocumentTableRow[];
}

export interface EditableDocumentExtraction {
  format: "DOCX" | "PDF";
  blocks: EditableDocumentBlock[];
  warnings: string[];
  diagnostics: {
    blockCount: number;
    tableCount: number;
    rowCount: number;
    cellCount: number;
    hyperlinkCount: number;
  };
}

export interface DocxConverter {
  convertToHtml(
    input: { buffer: Buffer },
    options?: { externalFileAccess?: boolean; includeEmbeddedStyleMap?: boolean },
  ): Promise<{ value: string; messages: Array<{ type?: string; message?: string }> }>;
}

export interface DocxExtractionOptions {
  maxBytes?: number;
  timeoutMs?: number;
  converter?: DocxConverter;
}

interface HtmlNode {
  nodeName: string;
  tagName?: string;
  value?: string;
  attrs?: Array<{ name: string; value: string }>;
  childNodes?: HtmlNode[];
}

interface WorkerResult {
  ok: boolean;
  html?: string;
  messages?: Array<{ type?: string; message?: string }>;
  error?: string;
}

const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_BLOCKS = 10_000;
const MAX_TEXT_CHARACTERS = 300_000;

function nodeText(node: HtmlNode): string {
  if (node.nodeName === "#text") return node.value ?? "";
  if (node.tagName === "br") return "\\n";
  return (node.childNodes ?? []).map(nodeText).join("");
}

function descendants(node: HtmlNode, tag: string): HtmlNode[] {
  const found: HtmlNode[] = [];
  for (const child of node.childNodes ?? []) {
    if (child.tagName === tag) found.push(child);
    found.push(...descendants(child, tag));
  }
  return found;
}

function nodeTextWithoutNestedLists(node: HtmlNode): string {
  if (node.nodeName === "#text") return node.value ?? "";
  if (node.tagName === "ul" || node.tagName === "ol") return "";
  return (node.childNodes ?? []).map(nodeTextWithoutNestedLists).join("");
}

function descendantsWithoutNestedLists(node: HtmlNode, tag: string): HtmlNode[] {
  const found: HtmlNode[] = [];
  for (const child of node.childNodes ?? []) {
    if (child.tagName === "ul" || child.tagName === "ol") continue;
    if (child.tagName === tag) found.push(child);
    found.push(...descendantsWithoutNestedLists(child, tag));
  }
  return found;
}

function safeHttpTarget(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function parseConvertedHtml(html: string): { blocks: EditableDocumentBlock[]; warnings: string[] } {
  const root = parseFragment(html) as unknown as HtmlNode;
  const blocks: EditableDocumentBlock[] = [];
  const warnings: string[] = [];
  let tableIndex = 0;
  let paragraphIndex = 0;
  let listIndex = 0;
  let linkIndex = 0;

  const visit = (node: HtmlNode): void => {
    for (const child of node.childNodes ?? []) {
      const tag = child.tagName ?? "";
      if (/^h[1-6]$/.test(tag)) {
        const text = nodeText(child).trim();
        if (text) blocks.push({
          kind: "HEADING",
          locator: `block[${blocks.length}]`,
          level: Number(tag.slice(1)),
          text,
        });
        for (const anchor of descendants(child, "a")) addLink(anchor);
        continue;
      }
      if (tag === "p") {
        const text = nodeText(child).trim();
        const anchors = descendants(child, "a");
        const nonLinkText = (child.childNodes ?? [])
          .filter((item) => item.tagName !== "a")
          .map(nodeText).join("").trim();
        if (text && (nonLinkText.length > 0 || anchors.length === 0)) {
          blocks.push({ kind: "PARAGRAPH", locator: `paragraph[${paragraphIndex++}]`, text });
        }
        for (const anchor of anchors) addLink(anchor);
        continue;
      }
      if (tag === "li") {
        const text = nodeTextWithoutNestedLists(child).trim();
        if (text) blocks.push({ kind: "LIST_ITEM", locator: `list-item[${listIndex++}]`, text });
        for (const anchor of descendantsWithoutNestedLists(child, "a")) addLink(anchor);
        for (const nested of child.childNodes ?? []) {
          if (nested.tagName === "ul" || nested.tagName === "ol") visit(nested);
        }
        continue;
      }
      if (tag === "table") {
        const currentTable = tableIndex++;
        const rows = descendants(child, "tr").map((row, rowIndex) => ({
          rowIndex,
          cells: (row.childNodes ?? [])
            .filter((cell) => cell.tagName === "td" || cell.tagName === "th")
            .map((cell, cellIndex) => ({
              rowIndex,
              cellIndex,
              text: nodeText(cell).trim(),
              locator: `table[${currentTable}]/row[${rowIndex}]/cell[${cellIndex}]`,
            })),
        }));
        blocks.push({ kind: "TABLE", locator: `table[${currentTable}]`, rows });
        for (const anchor of descendants(child, "a")) addLink(anchor);
        if (descendants(child, "table").length > 0) {
          warnings.push(`Nested table content was flattened into the parent table at table[${currentTable}]; review the source document.`);
        }
        continue;
      }
      if (tag === "a") {
        addLink(child);
        continue;
      }
      visit(child);
    }
  };

  function addLink(anchor: HtmlNode): void {
    const href = anchor.attrs?.find((item) => item.name === "href")?.value ?? "";
    const text = nodeText(anchor).trim();
    if (!text) return;
    const safeTarget = safeHttpTarget(href);
    if (!safeTarget) {
      if (href) warnings.push("A non-HTTP(S) or relative hyperlink was omitted.");
      return;
    }
    blocks.push({ kind: "HYPERLINK", locator: `hyperlink[${linkIndex++}]`, href: safeTarget, text });
  }

  visit(root);
  const characters = blocks.reduce((sum, block) => {
    if (block.kind === "TABLE") return sum + (block.rows ?? []).reduce((rowSum, row) =>
      rowSum + row.cells.reduce((cellSum, cell) => cellSum + cell.text.length, 0), 0);
    return sum + (block.text?.length ?? 0);
  }, 0);
  if (blocks.length > MAX_BLOCKS || characters > MAX_TEXT_CHARACTERS) {
    throw new Error("DOCX extraction exceeded the configured block or text output limit.");
  }
  return { blocks, warnings };
}

function runIsolatedParser(bytes: Uint8Array, timeoutMs: number): Promise<WorkerResult> {
  const worker = new Worker(new URL("./docx-extraction-worker.js", import.meta.url), {
    workerData: { bytes: Buffer.from(bytes) },
    resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 },
  });
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      void worker.terminate().finally(() => reject(new Error("DOCX_PARSE_TIMEOUT")));
    }, timeoutMs);
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      callback();
    };
    worker.once("message", (message: WorkerResult) => finish(() => resolve(message)));
    worker.once("error", (error) => finish(() => reject(error)));
    worker.once("exit", (code) => {
      if (code !== 0) finish(() => reject(new Error(`DOCX parser worker exited with code ${code}.`)));
      else finish(() => reject(new Error("DOCX parser worker exited without a result.")));
    });
  });
}

/**
 * Converts a bounded DOCX buffer into semantic, evidence-addressable blocks.
 * Mammoth output is parsed as inert HTML and only allowlisted text and HTTP(S)
 * links are returned. The raw HTML is never rendered or returned to the caller.
 */
export async function extractDocxDocument(
  input: Uint8Array,
  options: DocxExtractionOptions = {},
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
    throw new Error("DOCX input is empty or exceeds the configured byte limit.");
  }
  if (input[0] !== 0x50 || input[1] !== 0x4b) {
    throw new Error("DOCX input must be a ZIP-based Office document.");
  }

  inspectDocxZip(input, { maxInputBytes: maxBytes });
  const converted = options.converter
    ? await options.converter.convertToHtml({ buffer: Buffer.from(input) }, {
        externalFileAccess: false,
        includeEmbeddedStyleMap: false,
      })
    : await runIsolatedParser(input, timeoutMs);

  if ("ok" in converted && converted.ok === false) {
    throw new Error(converted.error ?? "DOCX parser failed.");
  }
  const html = "ok" in converted ? converted.html ?? "" : converted.value;
  const parserMessages = "ok" in converted ? converted.messages ?? [] : converted.messages ?? [];
  const parsed = parseConvertedHtml(html);
  const warnings = parserMessages.map((message) => message.message ?? "DOCX conversion warning.");
  warnings.push(...parsed.warnings);
  if (parsed.blocks.length === 0) warnings.push("No supported text or table blocks were extracted.");

  const tables = parsed.blocks.filter((block) => block.kind === "TABLE");
  const rows = tables.flatMap((table) => table.rows ?? []);
  return {
    format: "DOCX",
    blocks: parsed.blocks,
    warnings,
    diagnostics: {
      blockCount: parsed.blocks.length,
      tableCount: tables.length,
      rowCount: rows.length,
      cellCount: rows.reduce((total, row) => total + row.cells.length, 0),
      hyperlinkCount: parsed.blocks.filter((block) => block.kind === "HYPERLINK").length,
    },
  };
}
