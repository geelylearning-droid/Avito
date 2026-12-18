import { parentPort, workerData } from "node:worker_threads";
import mammoth from "mammoth";
import { parseFragment } from "parse5";

function textContent(node) {
  if (node.nodeName === "#text") return node.value ?? "";
  if (node.tagName === "br") return "\n";
  return (node.childNodes ?? []).map(textContent).join("");
}

function descendants(node, tagName, result = []) {
  for (const child of node.childNodes ?? []) {
    if (child.tagName === tagName) result.push(child);
    descendants(child, tagName, result);
  }
  return result;
}

function safeHttpTarget(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function collectLinks(node, parentBlockIndex, blocks, warnings) {
  for (const anchor of descendants(node, "a")) {
    const text = textContent(anchor).trim();
    const href = anchor.attrs?.find((item) => item.name === "href")?.value ?? "";
    const target = safeHttpTarget(href);
    if (!target) {
      if (href) warnings.push("A non-HTTP(S) or relative hyperlink was omitted.");
      continue;
    }
    blocks.push({
      type: "HYPERLINK",
      index: blocks.length,
      locator: `block:${parentBlockIndex}/link:${blocks.length}`,
      parentBlockIndex,
      text,
      target,
    });
  }
}

function extractBlocks(html) {
  const root = parseFragment(html);
  const blocks = [];
  const warnings = [];
  let tableIndex = 0;

  const walk = (node) => {
    for (const child of node.childNodes ?? []) {
      const tag = child.tagName ?? "";
      if (/^h[1-6]$/.test(tag)) {
        const index = blocks.length;
        blocks.push({
          type: "HEADING",
          index,
          locator: `block:${index}`,
          level: Number(tag.slice(1)),
          text: textContent(child).trim(),
        });
        collectLinks(child, index, blocks, warnings);
        continue;
      }
      if (tag === "p") {
        const index = blocks.length;
        const text = textContent(child).trim();
        if (text) {
          blocks.push({ type: "PARAGRAPH", index, locator: `block:${index}`, text });
          collectLinks(child, index, blocks, warnings);
        }
        continue;
      }
      if (tag === "li") {
        const index = blocks.length;
        const directText = (child.childNodes ?? [])
          .filter((item) => item.tagName !== "ul" && item.tagName !== "ol")
          .map(textContent).join("").trim();
        if (directText) {
          blocks.push({ type: "LIST_ITEM", index, locator: `block:${index}`, text: directText });
          collectLinks(child, index, blocks, warnings);
        }
        walk(child);
        continue;
      }
      if (tag === "table") {
        const currentTable = tableIndex++;
        const rows = descendants(child, "tr").map((row) =>
          (row.childNodes ?? []).filter((cell) => cell.tagName === "td" || cell.tagName === "th").map((cell) => textContent(cell).trim()),
        );
        const normalizedRows = rows.map((row) => row.filter((_, index) => index >= 0));
        const index = blocks.length;
        if (normalizedRows.some((row) => row.length > 0)) {
          blocks.push({
            type: "TABLE",
            index,
            locator: `table:${currentTable}`,
            tableIndex: currentTable,
            rows: normalizedRows,
            cells: normalizedRows.flatMap((row, rowIndex) =>
              row.map((text, columnIndex) => ({
                rowIndex,
                columnIndex,
                text,
                locator: `table:${currentTable}/row:${rowIndex}/cell:${columnIndex}`,
              })),
            ),
          });
          collectLinks(child, index, blocks, warnings);
        }
        continue;
      }
      if (tag === "ul" || tag === "ol") {
        walk(child);
        continue;
      }
      if (tag === "a") continue;
      walk(child);
    }
  };

  walk(root);
  return { blocks, warnings };
}

async function main() {
  const buffer = Buffer.from(workerData.bytes);
  const imageConverter = mammoth.images.imgElement(async () => ({ src: "" }));
  const result = await mammoth.convertToHtml(
    { buffer },
    {
      externalFileAccess: false,
      includeEmbeddedStyleMap: false,
      convertImage: imageConverter,
    },
  );
  const extracted = extractBlocks(result.value);
  const parserWarnings = (result.messages ?? [])
    .filter((message) => message.type === "warning")
    .map((message) => String(message.message).slice(0, 300));
  parentPort?.postMessage({
    ok: true,
    blocks: extracted.blocks,
    warnings: [...parserWarnings, ...extracted.warnings].slice(0, 100),
  });
}

main().catch((error) => {
  parentPort?.postMessage({
    ok: false,
    error: error instanceof Error ? error.message.slice(0, 300) : "DOCX parsing failed.",
  });
}).finally(() => parentPort?.close());
