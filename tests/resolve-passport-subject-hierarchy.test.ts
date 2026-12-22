import assert from "node:assert/strict";
import test from "node:test";
import { resolvePassportSubjectHierarchy } from "../src/application/property/resolve-passport-subject-hierarchy.js";
import type { StructuredPageExtraction } from "../src/integrations/property-collector/structured-page-extractor.js";

const extraction = (overrides: Partial<StructuredPageExtraction> = {}): Pick<StructuredPageExtraction, "subjectEntities" | "subjectRelations"> => ({
  subjectEntities: [
    { id: "#complex", scope: "COMPLEX", name: "ЖК «Речной парк»", locator: "jsonld/complex" },
    { id: "#building-2", scope: "BUILDING", name: "Корпус 2", locator: "jsonld/building" },
    { id: "#lot-42", scope: "LOT", name: "Квартира 42", reference: "42", locator: "jsonld/lot" },
    { id: "#unlinked", scope: "BUILDING", name: "Корпус 9", locator: "jsonld/unlinked" },
  ],
  subjectRelations: [
    { parentEntityId: "#complex", childEntityId: "#building-2", relation: "CONTAINS_PLACE", locator: "jsonld/complex/containsPlace" },
    { parentEntityId: "#building-2", childEntityId: "#lot-42", relation: "HAS_PART", locator: "jsonld/building/hasPart" },
  ],
  ...overrides,
});

test("creates building and numbered lot only from explicit complex-building-lot links", () => {
  let nextId = 0;
  const result = resolvePassportSubjectHierarchy(
    extraction(),
    { id: "passport-complex", name: "ЖК Речной парк" },
    () => "subject-" + (++nextId),
  );
  assert.deepEqual(result.buildings, [
    { id: "subject-1", complexId: "passport-complex", name: "Корпус 2" },
  ]);
  assert.deepEqual(result.lots, [
    { id: "subject-2", buildingId: "subject-1", unitReference: "42" },
  ]);
  assert.deepEqual(result.sourceEntitySubjects.get("#building-2"), { scope: "BUILDING", subjectId: "subject-1" });
  assert.deepEqual(result.sourceEntitySubjects.get("#lot-42"), { scope: "LOT", subjectId: "subject-2" });
  assert.equal(result.sourceEntitySubjects.has("#unlinked"), false);
});

test("does not create subjects when complex identity is not an exact match", () => {
  const result = resolvePassportSubjectHierarchy(
    extraction(),
    { id: "passport-complex", name: "ЖК Северный парк" },
    () => "unused",
  );
  assert.equal(result.buildings.length, 0);
  assert.equal(result.lots.length, 0);
});

test("quarantines ambiguous parents, duplicate building names and unnumbered lots", () => {
  const base = extraction();
  const result = resolvePassportSubjectHierarchy({
    subjectEntities: [
      ...base.subjectEntities,
      { id: "#building-2-copy", scope: "BUILDING", name: "Корпус 2", locator: "jsonld/copy" },
      { id: "#lot-unnumbered", scope: "LOT", name: "Квартира с видом на парк", locator: "jsonld/unnumbered" },
    ],
    subjectRelations: [
      ...base.subjectRelations,
      { parentEntityId: "#complex", childEntityId: "#building-2-copy", relation: "HAS_PART", locator: "jsonld/copy" },
      { parentEntityId: "#building-2-copy", childEntityId: "#lot-42", relation: "HAS_PART", locator: "jsonld/copy/lot" },
      { parentEntityId: "#building-2", childEntityId: "#lot-unnumbered", relation: "HAS_PART", locator: "jsonld/unnumbered" },
    ],
  }, { id: "passport-complex", name: "ЖК Речной парк" }, () => "unused");
  assert.equal(result.buildings.length, 0, "duplicate names must not create ambiguous passport buildings");
  assert.equal(result.lots.length, 0, "ambiguous and unnumbered units must remain unassigned");
});

test("does not attach a lot linked directly to a complex", () => {
  const base = extraction();
  const result = resolvePassportSubjectHierarchy({
    subjectEntities: base.subjectEntities,
    subjectRelations: [
      { parentEntityId: "#complex", childEntityId: "#lot-42", relation: "HAS_PART", locator: "jsonld/direct" },
    ],
  }, { id: "passport-complex", name: "ЖК Речной парк" }, () => "unused");
  assert.equal(result.buildings.length, 0);
  assert.equal(result.lots.length, 0);
});
