import assert from "node:assert/strict";
import test from "node:test";
import { normalizeRtfParserDocument } from "../src/integrations/property-collector/rtf-document-extractor.js";

test("normalizes RTF paragraphs and table cells into stable locators", () => {
  const bytes = Buffer.from("{\\rtf1\\ansi sample}", "ascii");
  const result = normalizeRtfParserDocument({
    body: [
      { part: "Body", text: "ЖК Пример\n" },
      { part: "Body", text: "Цена\t12500000 руб.\nПлощадь\t82 м²\n" },
      { part: "Header", text: "Не включать\n" },
      { part: { Note: 1 }, text: "Сноска\n" },
    ],
  }, bytes);

  assert.equal(result.format, "RTF");
  assert.deepEqual(result.blocks.map((block) => block.kind), ["PARAGRAPH", "TABLE"]);
  assert.equal(result.blocks[0]?.locator, "paragraph[0]");
  assert.equal(result.blocks[1]?.locator, "table[0]");
  assert.deepEqual(result.blocks[1]?.rows?.map((row) => row.cells.map((cell) => cell.text)), [
    ["Цена", "12500000 руб."],
    ["Площадь", "82 м²"],
  ]);
  assert.equal(result.blocks[1]?.rows?.[1]?.cells[1]?.locator, "table[0]/row[1]/cell[1]");
  assert.equal(result.diagnostics.cellCount, 4);
  assert.ok(result.warnings.some((warning) => warning.includes("Tabbed lines")));
});

test("reports uncertain single-cell table rows and hyperlink fields", () => {
  const bytes = Buffer.from("{\\rtf1\\ansi\\trowd\\row {\\field HYPERLINK}}", "ascii");
  const result = normalizeRtfParserDocument({
    body: [{ part: "Body", text: "Одна ячейка\nСсылка\n" }],
  }, bytes);
  assert.ok(result.warnings.some((warning) => warning.includes("table rows")));
  assert.ok(result.warnings.some((warning) => warning.includes("hyperlink")));
});

test("rejects malformed parser output and excessive text", () => {
  assert.throws(() => normalizeRtfParserDocument({ body: "bad" }, Buffer.from("{\\rtf1}")), /invalid document body/i);
  assert.throws(() => normalizeRtfParserDocument({ body: [{ text: "x".repeat(300_001) }] }, Buffer.from("{\\rtf1}")), /text output limit/i);
});

test("extracts original RTF bytes in the isolated WebAssembly worker", async () => {
  const { extractRtfDocument } = await import("../src/integrations/property-collector/rtf-document-extractor.js");
  const cp1251 = Buffer.concat([
    Buffer.from("{\\rtf1\\ansi\\ansicpg1251 ", "ascii"),
    Buffer.from([0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2]),
    Buffer.from("}", "ascii"),
  ]);
  const result = await extractRtfDocument(cp1251);
  assert.equal(result.format, "RTF");
  assert.equal(result.blocks[0]?.text, "Привет");

  const table = Buffer.from(
    "{\\rtf1\\ansi ЖК Пример\\par\\trowd\\cellx1000\\cellx2000\\pard\\intbl Цена\\cell 12500000 руб.\\cell\\row\\trowd\\cellx1000\\cellx2000\\pard\\intbl Площадь\\cell 82 м2\\cell\\row}",
    "utf8",
  );
  const tableResult = await extractRtfDocument(table);
  assert.equal(tableResult.diagnostics.tableCount, 1);
  assert.deepEqual(tableResult.blocks.find((block) => block.kind === "TABLE")?.rows?.map((row) =>
    row.cells.map((cell) => cell.text)), [
    ["Цена", "12500000 руб."],
    ["Площадь", "82 м2"],
  ]);
});

test("rejects malformed RTF and invalid input headers", async () => {
  const { extractRtfDocument } = await import("../src/integrations/property-collector/rtf-document-extractor.js");
  await assert.rejects(() => extractRtfDocument(Buffer.from("{\\rtf1\\ansi \\'zz}", "ascii")), /RTF Lexer/i);
  await assert.rejects(() => extractRtfDocument(Buffer.from("not RTF")), /valid RTF document header/i);
});
