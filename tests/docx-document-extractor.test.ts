import assert from "node:assert/strict";
import test from "node:test";
import { deflateRawSync } from "node:zlib";

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeStoredZip(entries: Array<{ name: string; content: string }>): Uint8Array {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let localOffset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const data = Buffer.from(entry.content, "utf8");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28); central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, name);
    localOffset += local.length + name.length + data.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirectory.length, 12); eocd.writeUInt32LE(localOffset, 16);
  return new Uint8Array(Buffer.concat([...localParts, centralDirectory, eocd]));
}

function createMinimalDocx(): Uint8Array {
  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
  <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
    <w:body>
      <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>ЖК Метрополь</w:t></w:r></w:p>
      <w:p><w:r><w:t>Срок сдачи: IV квартал 2027</w:t></w:r></w:p>
      <w:tbl><w:tblPr/><w:tblGrid/>
        <w:tr><w:tc><w:p><w:r><w:t>Планировка</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Площадь</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Цена</w:t></w:r></w:p></w:tc></w:tr>
        <w:tr><w:tc><w:p><w:r><w:t>1-комнатная</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>42,6 м²</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>8 950 000 ₽</w:t></w:r></w:p></w:tc></w:tr>
      </w:tbl>
      <w:p><w:hyperlink r:id="rId1"><w:r><w:t>Планировки</w:t></w:r></w:hyperlink></w:p>
      <w:sectPr/>
    </w:body>
  </w:document>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
  <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
    <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://developer.example/plans" TargetMode="External"/>
    <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  </Relationships>`;
  const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
  <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  </Types>`;
  return makeStoredZip([
    { name: "[Content_Types].xml", content: types },
    { name: "_rels/.rels", content: rels },
    { name: "word/document.xml", content: documentXml },
    { name: "word/_rels/document.xml.rels", content: `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://developer.example/plans" TargetMode="External"/></Relationships>` },
  ]);
}

test("runs a real Mammoth conversion on a generated DOCX with table-cell provenance", async () => {
  const result = await extractDocxDocument(createMinimalDocx());
  assert.ok(result.blocks.some((block) => block.kind === "HEADING" && block.text === "ЖК Метрополь"));
  assert.ok(result.blocks.some((block) => block.kind === "PARAGRAPH" && block.text === "Срок сдачи: IV квартал 2027"));
  const table = result.blocks.find((block) => block.kind === "TABLE");
  assert.ok(table);
  assert.equal(table.rows?.[1]?.cells[2]?.text, "8 950 000 ₽");
  assert.equal(table.rows?.[1]?.cells[2]?.locator, "table[0]/row[1]/cell[2]");
  assert.ok(result.blocks.some((block) => block.kind === "HYPERLINK" && block.href === "https://developer.example/plans"));
});

test("rejects unsafe ZIP paths before invoking Mammoth", async () => {
  const unsafe = makeStoredZip([{ name: "../escape.txt", content: "x" }]);
  await assert.rejects(() => extractDocxDocument(unsafe), /unsafe entry path/i);
});

test("rejects highly compressed ZIP entries before invoking Mammoth", async () => {
  const content = "A".repeat(100_000);
  const compressed = deflateRawSync(Buffer.from(content));
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4); header.writeUInt16LE(8, 8);
  header.writeUInt32LE(crc32(Buffer.from(content)), 14); header.writeUInt32LE(compressed.length, 18); header.writeUInt32LE(content.length, 22); header.writeUInt16LE(4, 26);
  const name = Buffer.from("data");
  const local = Buffer.concat([header, name, compressed]);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(crc32(Buffer.from(content)), 16); central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(content.length, 24); central.writeUInt16LE(4, 28);
  const directory = Buffer.concat([central, name]);
  const eocd = Buffer.alloc(22); eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(directory.length, 12); eocd.writeUInt32LE(local.length, 16);
  await assert.rejects(() => extractDocxDocument(new Uint8Array(Buffer.concat([local, directory, eocd]))), /decompression safety/i);
});

import { extractDocxDocument } from "../src/integrations/property-collector/docx-document-extractor.js";

const fakeDocx = createMinimalDocx();
const converter = (value: string) => ({ async convertToHtml() { return { value, messages: [] }; } });

test("extracts headings, paragraphs, lists, tables and hyperlinks", async () => {
  const html = '<h1>ЖК Метрополь</h1><p>Срок сдачи: IV квартал 2027</p><ul><li>Закрытая территория<ul><li>Детская площадка</li></ul></li><li>Паркинг</li></ul><table><tr><th>Планировка</th><th>Площадь</th><th>Цена</th></tr><tr><td>1-комнатная</td><td>42,6 м²</td><td>8 950 000 ₽</td></tr></table><p><a href="https://developer.example/plans">Планировки</a></p>';
  const result = await extractDocxDocument(fakeDocx, { converter: converter(html) });
  assert.equal(result.format, "DOCX");
  assert.ok(result.blocks.some((block) => block.kind === "HEADING" && block.level === 1 && block.text === "ЖК Метрополь"));
  assert.ok(result.blocks.some((block) => block.kind === "PARAGRAPH" && block.text === "Срок сдачи: IV квартал 2027"));
  assert.equal(result.blocks.filter((block) => block.kind === "LIST_ITEM").length, 3);
  assert.ok(result.blocks.some((block) => block.kind === "LIST_ITEM" && block.text === "Закрытая территория"));
  assert.ok(result.blocks.some((block) => block.kind === "LIST_ITEM" && block.text === "Детская площадка"));
  const table = result.blocks.find((block) => block.kind === "TABLE");
  assert.ok(table);
  assert.equal(table.rows?.[1]?.cells[2]?.text, "8 950 000 ₽");
  assert.equal(table.rows?.[1]?.cells[2]?.locator, "table[0]/row[1]/cell[2]");
  assert.ok(result.blocks.some((block) => block.kind === "HYPERLINK" && block.href === "https://developer.example/plans"));
  assert.deepEqual(result.diagnostics, { blockCount: 7, tableCount: 1, rowCount: 2, cellCount: 6, hyperlinkCount: 1 });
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
