import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import type * as ExcelJSTypes from "exceljs";

const ExcelJS = createRequire(import.meta.url)("exceljs") as typeof import("exceljs");
import test from "node:test";
import {
  inspectPassportArchive,
  readPassportArchiveDocuments,
  type PassportArchiveDocumentResult,
} from "../src/application/bulk-publication/passport-archive-import.js";
import { parseBulkXlsx } from "../src/application/bulk-publication/xlsx-import.js";
import { validateSafeZipEntryName } from "../src/application/bulk-publication/zip-safety.js";

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeStoredZip(files: ReadonlyArray<{ name: string; data: string; mode?: number }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const data = Buffer.from(file.data, "utf8");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, name, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt32LE((((file.mode ?? 0o100644) << 16) >>> 0), 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);
    offset += local.length + name.length + data.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, centralDirectory, end]);
}

async function withTempDir(run: (directory: string) => Promise<void>): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), "bulk-publication-"));
  try {
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("XLSX import reads a single worksheet and preserves cell text", async () => {
  await withTempDir(async (directory) => {
    const filePath = join(directory, "inventory.xlsx");
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Inventory");
    sheet.addRow(["source_id", "title", "price"]);
    sheet.addRow(["apt-1", "Квартира, 2 комнаты", 12_500_000]);
    sheet.addRow(["apt-2", "Новая строка", 9_750_000]);
    await workbook.xlsx.writeFile(filePath);

    const parsed = await parseBulkXlsx(filePath);
    assert.deepEqual(parsed.headers, ["source_id", "title", "price"]);
    assert.equal(parsed.rows.length, 2);
    assert.equal(parsed.rows[0]?.values.title, "Квартира, 2 комнаты");
    assert.equal(parsed.rows[0]?.values.price, "12500000");
  });
});

test("XLSX import rejects formulas and ambiguous multi-sheet workbooks", async () => {
  await withTempDir(async (directory) => {
    const formulaPath = join(directory, "formula.xlsx");
    const formulaBook = new ExcelJS.Workbook();
    const formulaSheet = formulaBook.addWorksheet("Inventory");
    formulaSheet.addRow(["source_id", "price"]);
    formulaSheet.addRow(["apt-1", { formula: "100+200", result: 300 }]);
    await formulaBook.xlsx.writeFile(formulaPath);
    await assert.rejects(() => parseBulkXlsx(formulaPath), /formulas and error cells/);

    const multiPath = join(directory, "multi.xlsx");
    const multiBook = new ExcelJS.Workbook();
    multiBook.addWorksheet("Inventory").addRows([["source_id"], ["apt-1"]]);
    multiBook.addWorksheet("Notes").addRows([["note"], ["not an inventory"]]);
    await multiBook.xlsx.writeFile(multiPath);
    await assert.rejects(() => parseBulkXlsx(multiPath), /exactly one non-empty worksheet/);
    const selected = await parseBulkXlsx(multiPath, { sheetName: "Inventory" });
    assert.equal(selected.rows[0]?.values.source_id, "apt-1");
  });
});

test("XLSX import enforces worksheet row and column limits", async () => {
  await withTempDir(async (directory) => {
    const filePath = join(directory, "wide.xlsx");
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Inventory");
    sheet.addRow(["source_id", "title", "extra"]);
    sheet.addRow(["apt-1", "A", "B"]);
    await workbook.xlsx.writeFile(filePath);
    await assert.rejects(() => parseBulkXlsx(filePath, {
      limits: { maxBytes: 10_000_000, maxRows: 10, maxColumns: 2, maxCellCharacters: 100, },
    }), /column limit/);
  });
});

test("ZIP entry path validation rejects traversal, absolute paths and backslashes", () => {
  assert.throws(() => validateSafeZipEntryName("../escape.pdf"), /unsafe entry path/);
  assert.throws(() => validateSafeZipEntryName("/absolute.pdf"), /unsafe entry path/);
  assert.throws(() => validateSafeZipEntryName("C:/drive.pdf"), /unsafe entry path/);
  assert.throws(() => validateSafeZipEntryName("folder\\escape.pdf"), /unsafe entry path/);
  assert.equal(validateSafeZipEntryName("passports/apt-1.pdf").normalizedPath, "passports/apt-1.pdf");
});

test("passport ZIP uses a manifest and streams one file at a time", async () => {
  await withTempDir(async (directory) => {
    const filePath = join(directory, "passports.zip");
    const manifest = "source_id,file_path,document_type\napt-1,passports/apt-1.pdf,PDF";
    const zip = makeStoredZip([
      { name: "manifest.csv", data: manifest },
      { name: "passports/apt-1.pdf", data: "not-a-real-pdf" },
    ]);
    await writeFile(filePath, zip);

    const inspection = await inspectPassportArchive(filePath);
    assert.equal(inspection.propertyCount, 1);
    assert.equal(inspection.items[0]?.sourceId, "apt-1");
    const results: PassportArchiveDocumentResult[] = [];
    for await (const result of readPassportArchiveDocuments(filePath)) results.push(result);
    assert.equal(results.length, 1);
    assert.equal(results[0]?.status, "NEEDS_REVIEW");
  });
});

test("passport ZIP rejects duplicate IDs, unreferenced files and symlinks", async () => {
  await withTempDir(async (directory) => {
    const duplicatePath = join(directory, "duplicate.zip");
    await writeFile(duplicatePath, makeStoredZip([
      { name: "manifest.csv", data: "source_id,file_path,document_type\napt-1,a.pdf,PDF\napt-1,b.pdf,PDF" },
      { name: "a.pdf", data: "%PDF-a" },
      { name: "b.pdf", data: "%PDF-b" },
    ]));
    await assert.rejects(() => inspectPassportArchive(duplicatePath), /duplicate source_id/);

    const extraPath = join(directory, "extra.zip");
    await writeFile(extraPath, makeStoredZip([
      { name: "manifest.csv", data: "source_id,file_path,document_type\napt-1,a.pdf,PDF" },
      { name: "a.pdf", data: "%PDF-a" },
      { name: "unlisted.txt", data: "not linked to an object" },
    ]));
    await assert.rejects(() => inspectPassportArchive(extraPath), /unreferenced file/);

    const symlinkPath = join(directory, "symlink.zip");
    await writeFile(symlinkPath, makeStoredZip([
      { name: "manifest.csv", data: "source_id,file_path,document_type\napt-1,a.pdf,PDF" },
      { name: "a.pdf", data: "%PDF-a", mode: 0o120777 },
    ]));
    await assert.rejects(() => inspectPassportArchive(symlinkPath), /link or special file/);
  });
});

test("passport ZIP rejects unsupported formats and path traversal in manifest", async () => {
  await withTempDir(async (directory) => {
    const unsupportedPath = join(directory, "unsupported.zip");
    await writeFile(unsupportedPath, makeStoredZip([
      { name: "manifest.csv", data: "source_id,file_path,document_type\napt-1,a.txt,TXT" },
      { name: "a.txt", data: "not a passport" },
    ]));
    await assert.rejects(() => inspectPassportArchive(unsupportedPath), /unsupported document_type/);

    const traversalPath = join(directory, "traversal.zip");
    await writeFile(traversalPath, makeStoredZip([
      { name: "manifest.csv", data: "source_id,file_path,document_type\napt-1,../a.pdf,PDF" },
      { name: "a.pdf", data: "%PDF-a" },
    ]));
    await assert.rejects(() => inspectPassportArchive(traversalPath), /unsafe entry path/);
  });
});
