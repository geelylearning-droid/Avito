import assert from "node:assert/strict";
import test from "node:test";
import { previewBulkPassportLinks } from "../src/application/bulk-publication/passport-link-preview.js";
import type { PassportArchiveDocumentResult } from "../src/application/bulk-publication/passport-archive-import.js";

function ready(sourceId: string, filePath = sourceId + ".docx"): PassportArchiveDocumentResult {
  return { status: "READY", sourceId, filePath, documentType: "DOCX", sha256: "a".repeat(64), text: "Паспорт объекта" };
}

function failed(sourceId: string): PassportArchiveDocumentResult {
  return { status: "NEEDS_REVIEW", sourceId, filePath: sourceId + ".pdf", documentType: "PDF", sha256: "b".repeat(64), issue: "passport_text_extraction_failed", message: "PDF не содержит извлекаемого текста" };
}

test("matches passport archive only by exact stable source ID", () => {
  const result = previewBulkPassportLinks(
    [{ id: "item-1", sequenceNo: 1, sourceId: "OBJ-001", action: "CREATE" }],
    [ready("OBJ-001")],
  );
  assert.equal(result[0]?.status, "MATCHED_NEEDS_REVIEW");
  assert.equal(result[0]?.itemId, "item-1");
});

test("does not fuzzy-match source IDs or ignore case", () => {
  const result = previewBulkPassportLinks(
    [{ id: "item-1", sequenceNo: 1, sourceId: "obj-001", action: "CREATE" }],
    [ready("OBJ-001")],
  );
  assert.equal(result[0]?.status, "BATCH_ITEM_NOT_FOUND");
});

test("isolates duplicate IDs in either source", () => {
  const batchDuplicate = previewBulkPassportLinks(
    [
      { id: "item-1", sequenceNo: 1, sourceId: "OBJ-001", action: "CREATE" },
      { id: "item-2", sequenceNo: 2, sourceId: "OBJ-001", action: "UPDATE_CANDIDATE" },
    ],
    [ready("OBJ-001")],
  );
  assert.equal(batchDuplicate[0]?.status, "DUPLICATE_BATCH_SOURCE_ID");

  const archiveDuplicate = previewBulkPassportLinks(
    [{ id: "item-1", sequenceNo: 1, sourceId: "OBJ-001", action: "CREATE" }],
    [ready("OBJ-001", "a.docx"), ready("OBJ-001", "b.docx")],
  );
  assert.deepEqual(archiveDuplicate.map(item => item.status), [
    "DUPLICATE_ARCHIVE_SOURCE_ID",
    "DUPLICATE_ARCHIVE_SOURCE_ID",
  ]);
});

test("does not attach passports to conflicted or NOOP import rows", () => {
  const result = previewBulkPassportLinks(
    [
      { id: "item-1", sequenceNo: 1, sourceId: "OBJ-001", action: "CONFLICT" },
      { id: "item-2", sequenceNo: 2, sourceId: "OBJ-002", action: "NOOP" },
    ],
    [ready("OBJ-001"), ready("OBJ-002")],
  );
  assert.deepEqual(result.map(item => item.status), ["BATCH_ITEM_CONFLICT", "BATCH_ITEM_NOOP"]);
});

test("preserves extraction failures as review work, not successful matches", () => {
  const result = previewBulkPassportLinks(
    [{ id: "item-1", sequenceNo: 1, sourceId: "OBJ-001", action: "CREATE" }],
    [failed("OBJ-001")],
  );
  assert.equal(result[0]?.status, "PASSPORT_EXTRACTION_FAILED");
});

test("reports archive rows with missing source IDs and unmatched archive entries", () => {
  const missing = { ...ready("OBJ-001"), sourceId: " " };
  const result = previewBulkPassportLinks(
    [{ id: "item-1", sequenceNo: 1, sourceId: "OBJ-002", action: "CREATE" }],
    [missing, ready("OBJ-999")],
  );
  assert.deepEqual(result.map(item => item.status), ["ARCHIVE_SOURCE_ID_MISSING", "BATCH_ITEM_NOT_FOUND"]);
});
