import assert from "node:assert/strict";
import test from "node:test";
import { toPassportFactCandidate } from "../src/integrations/property-collector/passport-candidate-adapter.js";
import type { PageFieldCandidate } from "../src/integrations/property-collector/structured-page-extractor.js";

const candidate: PageFieldCandidate = {
  fieldKey: "property.area",
  value: "54.2",
  strategy: "JSON_LD",
  locator: "script[type=application/ld+json]#1/node[0]/floorSize.value",
  subjectHint: "LOT",
  confidence: 0.78,
};

test("maps extracted values into explicitly scoped passport candidates", () => {
  const fact = toPassportFactCandidate(candidate, {
    id: "fact-candidate-1",
    scope: "LOT",
    subjectId: "lot-42",
    sourceId: "developer-site",
    evidenceId: "evidence-1",
    observedAt: "2026-12-18T12:00:00.000Z",
  });
  assert.equal(fact.factKey, "lot.total_area");
  assert.equal(fact.scope, "LOT");
  assert.equal(fact.subjectId, "lot-42");
  assert.equal(fact.rawValue, "54.2");
  assert.equal(fact.status, "CANDIDATE");
  assert.equal(fact.extractionMethod, "STRUCTURED_DATA");
});

test("does not infer passport scope from page markup", () => {
  const complexHint: PageFieldCandidate = { ...candidate, subjectHint: "COMPLEX" };
  const fact = toPassportFactCandidate(complexHint, {
    id: "fact-candidate-2",
    scope: "LOT",
    subjectId: "lot-42",
    sourceId: "developer-site",
    evidenceId: "evidence-2",
    observedAt: "2026-12-18T12:00:00.000Z",
  });
  assert.equal(fact.scope, "LOT");
  assert.equal(fact.subjectId, "lot-42");
  assert.equal(fact.status, "CANDIDATE");
});

test("maps page metadata to a candidate without promoting it to verified", () => {
  const metaCandidate: PageFieldCandidate = {
    ...candidate,
    fieldKey: "page.title",
    value: "ЖК Метрополь",
    strategy: "OPEN_GRAPH",
    subjectHint: "UNRESOLVED",
  };
  const fact = toPassportFactCandidate(metaCandidate, {
    id: "fact-candidate-3",
    scope: "COMPLEX",
    subjectId: "complex-1",
    sourceId: "developer-site",
    evidenceId: "evidence-3",
    observedAt: "2026-12-18T12:00:00.000Z",
  });
  assert.equal(fact.factKey, "page.title");
  assert.equal(fact.extractionMethod, "FIELD_MAPPING");
  assert.equal(fact.status, "CANDIDATE");
});
