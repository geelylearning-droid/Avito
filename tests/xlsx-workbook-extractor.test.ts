import assert from "node:assert/strict";
import test from "node:test";
import { extractXlsxWorkbook } from "../src/integrations/property-collector/xlsx-workbook-extractor.js";
import { makeXlsxFixture } from "./helpers/xlsx-fixture.js";

test("extracts shared strings, physical cell locators, formulas and number formats from multiple sheets", async () => {
  const result = await extractXlsxWorkbook(makeXlsxFixture());
  assert.equal(result.sheets.length, 2);
  assert.equal(result.sheets[0]?.name, "Квартиры");
  assert.equal(result.sheets[0]?.rows[0]?.rowNumber, 1);
  assert.equal(result.sheets[0]?.rows[0]?.cells[0]?.value, "Корпус");
  assert.equal(result.sheets[0]?.rows[0]?.cells[3]?.value, "Цена");
  const formula = result.sheets[0]?.rows[1]?.cells[3];
  assert.equal(formula?.formula, "SUM(10000000,500000)");
  assert.equal(formula?.cachedValue, "10500000");
  assert.equal(formula?.value, "10500000");
  assert.equal(formula?.numberFormat, "#,##0 ₽");
  assert.equal(result.sheets[1]?.name, "Архив");
  assert.equal(result.sheets[1]?.rows[0]?.cells[0]?.value, "Другой лист");
});

test("rejects external relationships and macro-enabled workbook declarations", async () => {
  await assert.rejects(() => extractXlsxWorkbook(makeXlsxFixture({ externalRelationship: true })), /external relationships/i);
  await assert.rejects(() => extractXlsxWorkbook(makeXlsxFixture({ macroContentType: true })), /macro-enabled/i);
});

test("rejects path traversal and unsupported workbook parts before parsing", async () => {
  await assert.rejects(() => extractXlsxWorkbook(makeXlsxFixture({
    extraEntries: [{ name: "../outside.xml", content: "<x/>" }],
  })), /unsafe|unsupported workbook part/i);
  await assert.rejects(() => extractXlsxWorkbook(new Uint8Array([0x50, 0x4b, 0x03, 0x04])), /byte limit|end-of-central/i);
});

test("rejects malformed worksheet XML and oversized cell coordinates", async () => {
  await assert.rejects(() => extractXlsxWorkbook(makeXlsxFixture({ malformedWorksheet: true })), /malformed XML/i);
  await assert.rejects(() => extractXlsxWorkbook(makeXlsxFixture({ oversizedCell: true })), /outside configured row\/column limits/i);
});

test("rejects highly compressed workbook parts before decompression", async () => {
  await assert.rejects(() => extractXlsxWorkbook(makeXlsxFixture({
    extraEntries: [{ name: "xl/theme/theme1.xml", content: "A".repeat(200_000), compress: true }],
  })), /compression-ratio limit/i);
});


test("rejects ZIP data descriptors and deeply nested XML before projection", async () => {
  await assert.rejects(() => extractXlsxWorkbook(makeXlsxFixture({ dataDescriptor: true })), /data-descriptor/i);
  await assert.rejects(() => extractXlsxWorkbook(makeXlsxFixture({ deeplyNestedWorksheet: true })), /nesting exceeds 64 levels/i);
});


test("rejects encrypted entries and duplicate OOXML part names", async () => {
  await assert.rejects(() => extractXlsxWorkbook(makeXlsxFixture({
    extraEntries: [{ name: "xl/theme/theme1.xml", content: "<theme/>", encrypted: true }],
  })), /encrypted|unsupported ZIP flags/i);
  await assert.rejects(() => extractXlsxWorkbook(makeXlsxFixture({
    extraEntries: [{ name: "[Content_Types].xml", content: "<Types/>" }],
  })), /duplicate ZIP entry name/i);
});
