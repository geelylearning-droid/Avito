import assert from "node:assert/strict";
import test from "node:test";
import { extractPdfDocument } from "../src/integrations/property-collector/pdf-document-extractor.js";

function makePdf(contentStream: string): Uint8Array {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(contentStream)} >>\nstream\n${contentStream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Uint8Array(Buffer.from(pdf, "ascii"));
}

test("extracts page-addressable text from a real PDF text layer", async () => {
  const pdf = makePdf("BT /F1 18 Tf 72 720 Td (Metropol Residential Complex) Tj ET");
  const result = await extractPdfDocument(pdf);
  assert.equal(result.format, "PDF");
  assert.equal(result.diagnostics.pageCount, 1);
  assert.equal(result.blocks[0]?.locator, "page[1]/line[0]");
  assert.match(result.blocks[0]?.text ?? "", /Metropol Residential Complex/);
  assert.deepEqual(result.diagnostics.pagesWithoutText, []);
});

test("marks pages without text as requiring OCR rather than inventing content", async () => {
  const result = await extractPdfDocument(makePdf(""));
  assert.equal(result.blocks.length, 0);
  assert.deepEqual(result.diagnostics.pagesWithoutText, [1]);
  assert.match(result.warnings.join(" "), /OCR is not enabled/);
});

test("rejects malformed, oversized and invalidly configured PDF inputs before parsing", async () => {
  await assert.rejects(() => extractPdfDocument(new Uint8Array()), /empty|byte limit/i);
  await assert.rejects(() => extractPdfDocument(new Uint8Array([1, 2, 3, 4, 5])), /%PDF-/);
  await assert.rejects(() => extractPdfDocument(makePdf(""), { maxBytes: 4 }), /byte limit/i);
  await assert.rejects(() => extractPdfDocument(makePdf(""), { maxPages: 501 }), /maxPages/i);
});
