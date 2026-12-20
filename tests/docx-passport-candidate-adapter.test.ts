import assert from "node:assert/strict";
import test from "node:test";
import { mapDocxToPassportCandidates } from "../src/integrations/property-collector/docx-passport-candidate-adapter.js";
import type { EditableDocumentExtraction } from "../src/integrations/property-collector/docx-document-extractor.js";

const extraction: EditableDocumentExtraction = {
  format: "DOCX",
  blocks: [
    { kind: "HEADING", locator: "block[0]", level: 1, text: "ЖК Метрополь" },
    { kind: "TABLE", locator: "table[0]", rows: [
      { rowIndex: 0, cells: [{ rowIndex: 0, cellIndex: 0, text: "Планировка", locator: "table[0]/row[0]/cell[0]" }] },
      { rowIndex: 1, cells: [{ rowIndex: 1, cellIndex: 0, text: "42,6 м²", locator: "table[0]/row[1]/cell[0]" }] },
    ] },
  ],
  warnings: [],
  diagnostics: { blockCount: 2, tableCount: 1, rowCount: 2, cellCount: 2, hyperlinkCount: 0 },
};

test("maps explicit DOCX table-cell selections into CANDIDATE passport facts with evidence", () => {
  let id = 0;
  const result = mapDocxToPassportCandidates(extraction, [{
    locator: "table[0]/row[1]/cell[0]",
    fieldKey: "property.area",
    scope: "LOT",
    subjectId: "lot-42",
    unit: "m²",
  }], {
    sourceId: "source-doc",
    artifactId: "artifact-doc",
    observedAt: "2026-12-18T10:00:00.000Z",
    createId: () => `id-${++id}`,
  });
  assert.equal(result.factCandidates.length, 1);
  assert.equal(result.factCandidates[0]?.factKey, "lot.total_area");
  assert.equal(result.factCandidates[0]?.normalizedValue, "42,6 м²");
  assert.equal(result.factCandidates[0]?.status, "CANDIDATE");
  assert.equal(result.factCandidates[0]?.extractionMethod, "DOCUMENT_PARSE");
  assert.equal(result.evidence[0]?.locatorKind, "TABLE_CELL");
  assert.equal(result.evidence[0]?.locator, "table[0]/row[1]/cell[0]");
  assert.equal(result.evidence[0]?.artifactId, "artifact-doc");
});

test("rejects scope mismatches, missing locators, invalid confidence and duplicate mappings", () => {
  const result = mapDocxToPassportCandidates(extraction, [
    { locator: "table[0]/row[1]/cell[0]", fieldKey: "property.price", scope: "COMPLEX", subjectId: "complex-1" },
    { locator: "not-found", fieldKey: "property.area", scope: "LOT", subjectId: "lot-42" },
    { locator: "table[0]/row[1]/cell[0]", fieldKey: "property.area", scope: "LOT", subjectId: "lot-42", confidence: 2 },
    { locator: "table[0]/row[1]/cell[0]", fieldKey: "property.area", scope: "LOT", subjectId: "lot-42" },
    { locator: "table[0]/row[1]/cell[0]", fieldKey: "property.area", scope: "LOT", subjectId: "lot-42" },
  ], {
    sourceId: "source-doc",
    artifactId: "artifact-doc",
    observedAt: "2026-12-18T10:00:00.000Z",
    createId: (kind) => kind,
  });
  assert.equal(result.factCandidates.length, 1);
  assert.equal(result.evidence.length, 1);
  assert.equal(result.skipped.length, 4);
  assert.match(result.skipped[0]?.reason ?? "", /cannot be assigned/i);
  assert.match(result.skipped[1]?.reason ?? "", /missing or empty/i);
  assert.match(result.skipped[2]?.reason ?? "", /confidence/i);
  assert.match(result.skipped[3]?.reason ?? "", /duplicate/i);
});


test("deduplicates equivalent field aliases by canonical fact key", () => {
  const result = mapDocxToPassportCandidates(extraction, [
    { locator: "block[0]", fieldKey: "property.name", scope: "COMPLEX", subjectId: "complex-1" },
    { locator: "block[0]", fieldKey: "complex.name", scope: "COMPLEX", subjectId: "complex-1" },
  ], {
    sourceId: "source-doc",
    artifactId: "artifact-doc",
    observedAt: "2026-12-18T10:00:00.000Z",
    createId: (kind) => kind,
  });
  assert.equal(result.factCandidates.length, 1);
  assert.equal(result.factCandidates[0]?.factKey, "complex.name");
  assert.equal(result.skipped.length, 1);
  assert.match(result.skipped[0]?.reason ?? "", /duplicate/i);
});


test("uses an inline paragraph value only when the selected field matches its exact label", () => {
  const inlineExtraction: EditableDocumentExtraction = {
    format: "DOCX",
    blocks: [{ kind: "PARAGRAPH", locator: "paragraph-inline", text: "Площадь квартиры: 42,6 м²" }],
    warnings: [],
    diagnostics: { blockCount: 1, tableCount: 0, rowCount: 0, cellCount: 0, hyperlinkCount: 0 },
  };
  const result = mapDocxToPassportCandidates(inlineExtraction, [{
    locator: "paragraph-inline",
    fieldKey: "property.area",
    scope: "LOT",
    subjectId: "lot-42",
  }], {
    sourceId: "source-inline",
    artifactId: "artifact-inline",
    observedAt: "2026-12-20T10:00:00.000Z",
    createId: (kind) => "inline-" + kind,
  });
  assert.equal(result.factCandidates[0]?.rawValue, "42,6 м²");
  assert.equal(result.evidence[0]?.excerpt, "Площадь квартиры: 42,6 м²");

  const mismatchedField = mapDocxToPassportCandidates(inlineExtraction, [{
    locator: "paragraph-inline",
    fieldKey: "property.price",
    scope: "LOT",
    subjectId: "lot-42",
  }], {
    sourceId: "source-inline",
    artifactId: "artifact-inline",
    observedAt: "2026-12-20T10:00:00.000Z",
    createId: (kind) => "mismatch-" + kind,
  });
  assert.equal(mismatchedField.factCandidates[0]?.rawValue, "Площадь квартиры: 42,6 м²",
    "the label is stripped only when the chosen field and scope match the exact suggestion");
});


test("preserves the full label/value/source-status row as candidate evidence", () => {
  const statusExtraction: EditableDocumentExtraction = {
    format: "DOCX",
    blocks: [{
      kind: "TABLE",
      locator: "table-status",
      rows: [{
        rowIndex: 0,
        cells: [
          { rowIndex: 0, cellIndex: 0, text: "Застройщик", locator: "table-status/row[0]/cell[0]" },
          { rowIndex: 0, cellIndex: 1, text: "ООО СЗ «Вектор»", locator: "table-status/row[0]/cell[1]" },
          { rowIndex: 0, cellIndex: 2, text: "РАСХОЖДЕНИЕ — требуется сверка", locator: "table-status/row[0]/cell[2]" },
        ],
      }],
    }],
    warnings: [],
    diagnostics: { blockCount: 1, tableCount: 1, rowCount: 1, cellCount: 3, hyperlinkCount: 0 },
  };
  const result = mapDocxToPassportCandidates(statusExtraction, [{
    locator: "table-status/row[0]/cell[1]",
    fieldKey: "property.developer",
    scope: "COMPLEX",
    subjectId: "complex-synthetic",
  }], {
    sourceId: "source-status",
    artifactId: "artifact-status",
    observedAt: "2026-12-20T10:00:00.000Z",
    createId: (kind) => "status-" + kind,
  });

  assert.equal(result.factCandidates[0]?.factKey, "complex.developer");
  assert.equal(result.factCandidates[0]?.rawValue, "ООО СЗ «Вектор»");
  assert.equal(result.factCandidates[0]?.status, "CANDIDATE");
  assert.equal(result.evidence[0]?.excerpt, "Застройщик | ООО СЗ «Вектор» | РАСХОЖДЕНИЕ — требуется сверка");
});
