import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { extractPropertyPassportDocument } from "../src/application/content/property-passport-document.js";

function makeDocx(xml: string): Buffer {
  const name = Buffer.from("word/document.xml");
  const data = deflateRawSync(Buffer.from(xml, "utf8"));
  const local = Buffer.alloc(30 + name.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(Buffer.byteLength(xml), 22);
  local.writeUInt16LE(name.length, 26);
  name.copy(local, 30);
  const central = Buffer.alloc(46 + name.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(Buffer.byteLength(xml), 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(0, 42);
  name.copy(central, 46);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length, 12);
  eocd.writeUInt32LE(local.length + data.length, 16);
  return Buffer.concat([local, data, central, eocd]);
}

function makePdf(content: string): Buffer {
  const stream = content;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + Buffer.byteLength(stream) + " >>\nstream\n" + stream + "\nendstream",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += (i + 1) + " 0 obj\n" + objects[i] + "\nendobj\n";
  }
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  for (const offset of offsets.slice(1)) pdf += String(offset).padStart(10, "0") + " 00000 n \n";
  pdf += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF";
  return Buffer.from(pdf, "utf8");
}

test("extracts DOCX paragraphs and keeps paragraph-level provenance", async () => {
  const bytes = makeDocx("<w:document xmlns:w=\"x\"><w:body><w:p><w:r><w:t>Комнат: 2</w:t></w:r></w:p><w:p><w:r><w:t>Общая площадь: 61,4 м²</w:t></w:r></w:p></w:body></w:document>");
  const result = await extractPropertyPassportDocument("object.docx", bytes);
  assert.equal(result.format, "DOCX");
  assert.equal(result.text, "Комнат: 2\nОбщая площадь: 61,4 м²");
  assert.deepEqual(result.paragraphs[1]?.source, { documentName: "object.docx", paragraph: 2, extractionMethod: "DOCX_TEXT" });
});

test("extracts DOCX table key-value cells into labelled source rows", async () => {
  const xml = "<w:document xmlns:w=\"x\"><w:body><w:tbl>" +
    "<w:tr><w:tc><w:p><w:r><w:t>Комнат</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>2</w:t></w:r></w:p></w:tc></w:tr>" +
    "<w:tr><w:tc><w:p><w:r><w:t>Общая площадь</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>61,4 м²</w:t></w:r></w:p></w:tc></w:tr>" +
    "</w:tbl></w:body></w:document>";
  const result = await extractPropertyPassportDocument("table.docx", makeDocx(xml));
  assert.equal(result.text, "Комнат: 2\nОбщая площадь: 61,4 м²");
  assert.equal(result.paragraphs[1]?.source.extractionMethod, "DOCX_TEXT");
});

test("extracts UTF-8 text files and rejects unsupported extensions", async () => {
  const result = await extractPropertyPassportDocument("object.txt", Buffer.from("\uFEFFГород: Казань\nКомнат: 2"));
  assert.equal(result.paragraphs.length, 2);
  await assert.rejects(() => extractPropertyPassportDocument("scan.pdf", makePdf(""), { recognizePdfPages: async () => [] }), /не найден текст/);
});

test("uses OCR for scanned PDF pages and retains confidence provenance", async () => {
  const pdf = makePdf("BT /F1 12 Tf 72 720 Td (A) Tj ET");
  const result = await extractPropertyPassportDocument("scan.pdf", pdf, {
    recognizePdfPages: async (_bytes, pages) => {
      assert.deepEqual(pages, [1]);
      return [{ pageNumber: 1, lines: [{ text: "Город: Казань", confidence: 92 }] }];
    },
  });
  assert.equal(result.format, "PDF");
  assert.equal(result.paragraphs[0]?.text, "Город: Казань");
  assert.equal(result.paragraphs[0]?.source.page, 1);
  assert.equal(result.paragraphs[0]?.source.extractionMethod, "PDF_OCR");
  assert.equal(result.paragraphs[0]?.source.confidence, 92);
  assert.ok(result.limitations.some(item => item.includes("OCR распознал страницы")));
});

test("extracts PDF text and retains page provenance", async () => {
  const pdf = makePdf("BT /F1 12 Tf 72 720 Td (City: Kazan - Rooms: 2 - Property: Residential apartment) Tj ET");
  const result = await extractPropertyPassportDocument("object.pdf", pdf);
  assert.equal(result.format, "PDF");
  assert.match(result.text, /City: Kazan/);
  assert.equal(result.paragraphs[0]?.source.page, 1);
});

test("rejects empty, oversized and path-like document names", async () => {
  await assert.rejects(() => extractPropertyPassportDocument("../object.docx", Buffer.from("x")), /имя документа/);
  await assert.rejects(() => extractPropertyPassportDocument("object.txt", Buffer.alloc(0)), /пуст/);
  await assert.rejects(() => extractPropertyPassportDocument("object.txt", Buffer.alloc(10 * 1024 * 1024 + 1)), /10 МБ/);
});
