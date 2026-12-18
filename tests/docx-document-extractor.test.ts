import assert from "node:assert/strict";
import test from "node:test";
import { extractDocxDocument } from "../src/integrations/property-collector/docx-document-extractor.js";

const fakeDocx = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]);
const converter = (value: string) => ({ async convertToHtml() { return { value, messages: [] }; } });

test("extracts headings, paragraphs, lists, tables and hyperlinks", async () => {
  const html = '<h1>ЖК Метрополь</h1><p>Срок сдачи: IV квартал 2027</p><ul><li>Закрытая территория</li><li>Паркинг</li></ul><table><tr><th>Планировка</th><th>Площадь</th><th>Цена</th></tr><tr><td>1-комнатная</td><td>42,6 м²</td><td>8 950 000 ₽</td></tr></table><p><a href="https://developer.example/plans">Планировки</a></p>';
  const result = await extractDocxDocument(fakeDocx, { converter: converter(html) });
  assert.equal(result.format, "DOCX");
  assert.ok(result.blocks.some((block) => block.kind === "HEADING" && block.level === 1 && block.text === "ЖК Метрополь"));
  assert.ok(result.blocks.some((block) => block.kind === "PARAGRAPH" && block.text === "Срок сдачи: IV квартал 2027"));
  assert.equal(result.blocks.filter((block) => block.kind === "LIST_ITEM").length, 2);
  const table = result.blocks.find((block) => block.kind === "TABLE");
  assert.ok(table);
  assert.equal(table.rows?.[1]?.cells[2]?.text, "8 950 000 ₽");
  assert.equal(table.rows?.[1]?.cells[2]?.locator, "table[0]/row[1]/cell[2]");
  assert.ok(result.blocks.some((block) => block.kind === "HYPERLINK" && block.href === "https://developer.example/plans"));
  assert.deepEqual(result.diagnostics, { blockCount: 6, tableCount: 1, rowCount: 2, cellCount: 6, hyperlinkCount: 1 });
});

test("rejects empty, oversized and non-ZIP input before invoking parser", async () => {
  let called = false;
  const spy = { async convertToHtml() { called = true; return { value: "", messages: [] }; } };
  await assert.rejects(() => extractDocxDocument(new Uint8Array(), { converter: spy }), /empty|byte limit/i);
  await assert.rejects(() => extractDocxDocument(fakeDocx, { maxBytes: 4, converter: spy }), /empty|byte limit/i);
  await assert.rejects(() => extractDocxDocument(new Uint8Array([1, 2, 3]), { converter: spy }), /ZIP-based/i);
  assert.equal(called, false);
});

test("rejects unsafe configured byte limits", async () => {
  await assert.rejects(() => extractDocxDocument(fakeDocx, { maxBytes: 30 * 1024 * 1024, converter: converter("") }), /maxBytes/i);
});

test("surfaces parser warnings and empty extraction", async () => {
  const result = await extractDocxDocument(fakeDocx, { converter: { async convertToHtml() { return { value: "<div></div>", messages: [{ type: "warning", message: "Unsupported Word construct." }] }; } } });
  assert.deepEqual(result.warnings, ["Unsupported Word construct.", "No supported text or table blocks were extracted."]);
  assert.equal(result.blocks.length, 0);
});

test("decodes entities as inert text", async () => {
  const result = await extractDocxDocument(fakeDocx, { converter: converter("<p>Цена &amp; площадь &lt; 50 м²</p><p>&lt;script&gt;alert(1)&lt;/script&gt;</p>") });
  assert.equal(result.blocks[0]?.text, "Цена & площадь < 50 м²");
  assert.equal(result.blocks[1]?.text, "<script>alert(1)</script>");
});
