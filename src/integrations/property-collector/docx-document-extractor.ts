import mammoth from "mammoth";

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
  format: "DOCX";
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
  convertToHtml(input: { buffer: Buffer }, options?: { externalFileAccess?: boolean }): Promise<{ value: string; messages: Array<{ type?: string; message?: string }> }>;
}

export interface DocxExtractionOptions {
  maxBytes?: number;
  converter?: DocxConverter;
}

interface HtmlNode {
  tag: string;
  attributes: Record<string, string>;
  children: Array<HtmlNode | string>;
}

const DEFAULT_MAX_BYTES = 10 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 500;
const MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
const MAX_ENTRY_UNCOMPRESSED_BYTES = 20 * 1024 * 1024;
const MAX_COMPRESSION_RATIO = 200;
const VOID_TAGS = new Set(["br", "img", "hr", "meta", "link", "input"]);

function validateDocxZipArchive(input: Uint8Array): void {
  const bytes = Buffer.from(input);
  const minimumEocdOffset = Math.max(0, bytes.length - 65_557);
  let eocdOffset = -1;
  for (let offset = bytes.length - 22; offset >= minimumEocdOffset; offset -= 1) {
    if (bytes.readUInt32LE(offset) === 0x06054b50) { eocdOffset = offset; break; }
  }
  if (eocdOffset < 0 || eocdOffset + 22 > bytes.length) throw new Error("DOCX ZIP central directory is missing or malformed.");
  const entryCount = bytes.readUInt16LE(eocdOffset + 10);
  const centralDirectorySize = bytes.readUInt32LE(eocdOffset + 12);
  const centralDirectoryOffset = bytes.readUInt32LE(eocdOffset + 16);
  if (entryCount < 1 || entryCount > MAX_ZIP_ENTRIES || centralDirectoryOffset + centralDirectorySize > eocdOffset) {
    throw new Error("DOCX ZIP archive exceeds entry limits or has an invalid directory.");
  }
  let cursor = centralDirectoryOffset;
  let totalUncompressed = 0;
  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > bytes.length || bytes.readUInt32LE(cursor) !== 0x02014b50) throw new Error("DOCX ZIP central directory entry is malformed.");
    const compressedSize = bytes.readUInt32LE(cursor + 20);
    const uncompressedSize = bytes.readUInt32LE(cursor + 24);
    const nameLength = bytes.readUInt16LE(cursor + 28);
    const extraLength = bytes.readUInt16LE(cursor + 30);
    const commentLength = bytes.readUInt16LE(cursor + 32);
    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLength;
    if (nameEnd > bytes.length) throw new Error("DOCX ZIP entry name is truncated.");
    const entryName = bytes.toString("utf8", nameStart, nameEnd).replaceAll(String.fromCharCode(92), "/");
    if (entryName.startsWith("/") || /^[a-zA-Z]:/.test(entryName) || entryName.split("/").some((part) => part === "..")) {
      throw new Error("DOCX ZIP archive contains an unsafe entry path.");
    }
    if (uncompressedSize > MAX_ENTRY_UNCOMPRESSED_BYTES || (compressedSize === 0 && uncompressedSize > 0) ||
        (compressedSize > 0 && uncompressedSize / compressedSize > MAX_COMPRESSION_RATIO)) {
      throw new Error("DOCX ZIP entry exceeds decompression safety limits.");
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) throw new Error("DOCX ZIP archive exceeds the total uncompressed size limit.");
    cursor = nameEnd + extraLength + commentLength;
  }
  if (cursor !== centralDirectoryOffset + centralDirectorySize) throw new Error("DOCX ZIP central directory size does not match its entries.");
}
function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(parseInt(code, 16)));
}

function parseAttributes(raw: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const pattern = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  for (const match of raw.matchAll(pattern)) {
    const key = match[1]?.toLowerCase();
    if (key) attributes[key] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attributes;
}

function parseHtmlTree(html: string): HtmlNode {
  const root: HtmlNode = { tag: "root", attributes: {}, children: [] };
  const stack: HtmlNode[] = [root];
  const tokens = html.match(/<!--[\s\S]*?-->|<![^>]*>|<[^>]+>|[^<]+/g) ?? [];
  for (const token of tokens) {
    if (token.startsWith("<!--") || token.startsWith("<!")) continue;
    if (token.startsWith("</")) {
      const tag = token.slice(2, -1).trim().toLowerCase();
      for (let index = stack.length - 1; index > 0; index -= 1) {
        if (stack[index]?.tag === tag) {
          stack.length = index;
          break;
        }
      }
      continue;
    }
    if (token.startsWith("<")) {
      const match = token.match(/^<([\w:-]+)([\s\S]*?)\/?\s*>$/);
      if (!match?.[1]) continue;
      const tag = match[1].toLowerCase();
      const node: HtmlNode = { tag, attributes: parseAttributes(match[2] ?? ""), children: [] };
      stack[stack.length - 1]?.children.push(node);
      if (!VOID_TAGS.has(tag) && !token.endsWith("/>")) stack.push(node);
      continue;
    }
    stack[stack.length - 1]?.children.push(decodeEntities(token));
  }
  return root;
}

function nodeText(node: HtmlNode | string): string {
  if (typeof node === "string") return node;
  return node.children.map(nodeText).join("");
}

function descendants(node: HtmlNode, tag: string): HtmlNode[] {
  const found: HtmlNode[] = [];
  for (const child of node.children) {
    if (typeof child === "string") continue;
    if (child.tag === tag) found.push(child);
    found.push(...descendants(child, tag));
  }
  return found;
}

function parseConvertedHtml(html: string): EditableDocumentBlock[] {
  const root = parseHtmlTree(html);
  const blocks: EditableDocumentBlock[] = [];
  let tableIndex = 0;
  let paragraphIndex = 0;
  let listIndex = 0;
  let linkIndex = 0;

  const visit = (node: HtmlNode): void => {
    for (const child of node.children) {
      if (typeof child === "string") continue;
      if (/^h[1-6]$/.test(child.tag)) {
        const text = nodeText(child).trim();
        if (text) blocks.push({ kind: "HEADING", locator: `block[${blocks.length}]`, level: Number(child.tag[1]), text });
      } else if (child.tag === "p") {
        const text = nodeText(child).trim();
        if (text) blocks.push({ kind: "PARAGRAPH", locator: `paragraph[${paragraphIndex++}]`, text });
      } else if (child.tag === "li") {
        const text = nodeText(child).trim();
        if (text) blocks.push({ kind: "LIST_ITEM", locator: `list-item[${listIndex++}]`, text });
      } else if (child.tag === "table") {
        const currentTable = tableIndex++;
        const rows = descendants(child, "tr").map((row, rowIndex) => ({
          rowIndex,
          cells: row.children.filter((cell): cell is HtmlNode => typeof cell !== "string" && (cell.tag === "td" || cell.tag === "th"))
            .map((cell, cellIndex) => ({
              rowIndex,
              cellIndex,
              text: nodeText(cell).trim(),
              locator: `table[${currentTable}]/row[${rowIndex}]/cell[${cellIndex}]`,
            })),
        }));
        blocks.push({ kind: "TABLE", locator: `table[${currentTable}]`, rows });
        continue;
      } else if (child.tag === "a") {
        const href = child.attributes.href;
        const text = nodeText(child).trim();
        if (href && text) blocks.push({ kind: "HYPERLINK", locator: `hyperlink[${linkIndex++}]`, href, text });
      }
      visit(child);
    }
  };
  visit(root);
  return blocks;
}

/**
 * Converts an uploaded DOCX buffer into ordered, evidence-addressable blocks.
 * Mammoth output is parsed as inert text; generated HTML is never rendered.
 */
export async function extractDocxDocument(
  input: Uint8Array,
  options: DocxExtractionOptions = {},
): Promise<EditableDocumentExtraction> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 25 * 1024 * 1024) {
    throw new Error("maxBytes must be an integer from 1 byte to 25 MiB.");
  }
  if (input.byteLength === 0 || input.byteLength > maxBytes) {
    throw new Error("DOCX input is empty or exceeds the configured byte limit.");
  }
  if (input[0] !== 0x50 || input[1] !== 0x4b) {
    throw new Error("DOCX input must be a ZIP-based Office document.");
  }

  validateDocxZipArchive(input);
  const converter = options.converter ?? mammoth;
  const converted = await converter.convertToHtml({ buffer: Buffer.from(input) }, { externalFileAccess: false });
  const blocks = parseConvertedHtml(converted.value);
  const tables = blocks.filter((block) => block.kind === "TABLE");
  const rows = tables.flatMap((table) => table.rows ?? []);
  const warnings = (converted.messages ?? []).map((message) => message.message ?? "DOCX conversion warning.");
  if (blocks.length === 0) warnings.push("No supported text or table blocks were extracted.");
  return {
    format: "DOCX",
    blocks,
    warnings,
    diagnostics: {
      blockCount: blocks.length,
      tableCount: tables.length,
      rowCount: rows.length,
      cellCount: rows.reduce((total, row) => total + row.cells.length, 0),
      hyperlinkCount: blocks.filter((block) => block.kind === "HYPERLINK").length,
    },
  };
}
