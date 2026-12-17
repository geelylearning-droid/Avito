import assert from "node:assert/strict";
import test from "node:test";
import {
  buildBulkImportPlan,
  chunkBulkImportItems,
  hashBulkImportValues,
  parseBulkCsv,
} from "../src/application/bulk-publication/csv-import.js";

test("CSV parser supports BOM, escaped quotes, commas and quoted newlines", () => {
  const parsed = parseBulkCsv('\uFEFFsource_id,title,description\r\nA-1,"Квартира, 2 комнаты","Первая строка\nВторая ""важная"" строка"\r\n');
  assert.deepEqual(parsed.headers, ["source_id", "title", "description"]);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0]?.values.title, "Квартира, 2 комнаты");
  assert.equal(parsed.rows[0]?.values.description, 'Первая строка\nВторая "важная" строка');
});

test("CSV parser rejects malformed quoting and duplicate/empty headers", () => {
  assert.throws(() => parseBulkCsv('id,title\nA-1,"broken'), /unterminated quoted field/);
  assert.throws(() => parseBulkCsv("id,ID\nA-1,A-2"), /duplicate column/);
  assert.throws(() => parseBulkCsv("id,\nA-1,value"), /empty column name/);
});

test("row-level column and cell errors stay isolated to their rows", () => {
  const parsed = parseBulkCsv("source_id,title\nA-1,Normal\nA-2\nA-3,This title is too long", {
    maxBytes: 1000, maxRows: 10, maxColumns: 10, maxCellCharacters: 8,
  });
  assert.deepEqual(parsed.rows[0]?.issues, []);
  assert.equal(parsed.rows[1]?.issues[0]?.code, "row_column_count_mismatch");
  assert.equal(parsed.rows[2]?.issues[0]?.code, "cell_too_long");
});

test("import preview distinguishes create, no-op, update candidate and conflicts", () => {
  const parsed = parseBulkCsv("source_id,title\nnew-1,Fresh\nkeep-1,Same\nchange-1,Changed\ndup-1,One\ndup-1,Two\n,Missing ID");
  const keepHash = hashBulkImportValues({ source_id: "keep-1", title: "Same" });
  const plan = buildBulkImportPlan(parsed, "source_id", [
    { sourceId: "keep-1", contentHash: keepHash },
    { sourceId: "change-1", contentHash: "old-hash" },
  ]);
  assert.deepEqual(plan.counts, { CREATE: 1, UPDATE_CANDIDATE: 1, NOOP: 1, CONFLICT: 3 });
  assert.equal(plan.items[3]?.action, "CONFLICT");
  assert.equal(plan.items[4]?.action, "CONFLICT");
  assert.equal(plan.items[5]?.action, "CONFLICT");
});

test("9,000-row import fixture is deterministic and chunked without losing records", () => {
  const lines = ["source_id,title"];
  for (let index = 1; index <= 9_000; index += 1) {
    lines.push(`property-${index},Listing ${index}`);
  }
  const parsed = parseBulkCsv(lines.join("\n"));
  const plan = buildBulkImportPlan(parsed, "source_id");
  const chunks = [...chunkBulkImportItems(plan.items, 250)];
  assert.equal(plan.items.length, 9_000);
  assert.equal(plan.counts.CREATE, 9_000);
  assert.equal(chunks.length, 36);
  assert.ok(chunks.every((chunk) => chunk.length <= 250));
  assert.equal(chunks.reduce((sum, chunk) => sum + chunk.length, 0), 9_000);
  assert.equal(plan.batchFingerprint, buildBulkImportPlan(parsed, "source_id").batchFingerprint);
});

test("row order does not change the batch fingerprint when records are unchanged", () => {
  const first = buildBulkImportPlan(parseBulkCsv("source_id,title\nA,One\nB,Two"), "source_id");
  const second = buildBulkImportPlan(parseBulkCsv("source_id,title\nB,Two\nA,One"), "source_id");
  assert.equal(first.batchFingerprint, second.batchFingerprint);
});

test("CSV byte and row limits are enforced as application safety limits", () => {
  assert.throws(() => parseBulkCsv("id\nA\nB", {
    maxBytes: 100, maxRows: 1, maxColumns: 10, maxCellCharacters: 10,
  }), /row limit/);
  assert.throws(() => parseBulkCsv("id\nA", {
    maxBytes: 2, maxRows: 10, maxColumns: 10, maxCellCharacters: 10,
  }), /byte limit/);
});


test("CSV headers such as __proto__ are retained as ordinary own data properties", () => {
  const parsed = parseBulkCsv("source_id,__proto__,constructor\\nA-1,plain text,another value");
  const values = parsed.rows[0]!.values;
  assert.equal(Object.hasOwn(values, "__proto__"), true);
  assert.equal(values["__proto__"], "plain text");
  assert.equal(Object.hasOwn(values, "constructor"), true);
  assert.equal(values.constructor, "another value");
});
