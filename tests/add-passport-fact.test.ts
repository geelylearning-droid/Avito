import assert from "node:assert/strict";
import test from "node:test";
import type { PropertyPassportDraft } from "../src/domain/property-passport.js";
import { addPassportFact } from "../src/application/property/add-passport-fact.js";

const at = "2026-12-19T10:00:00.000Z";
function passport(): PropertyPassportDraft {
  return {
    schemaVersion: "1.1", passportId: "passport-1", createdAt: at,
    complex: { id: "complex-1", name: "ЖК Северный парк", city: "Воронеж" },
    buildings: [{ id: "building-1", complexId: "complex-1", name: "Корпус 1" }],
    lots: [{ id: "lot-1", buildingId: "building-1", unitReference: "101" }],
    sources: [{ id: "source-operator", kind: "OPERATOR", authority: "OPERATOR_CONFIRMATION", evidenceClass: "C", title: "Подтверждение менеджера", accessStatus: "ALLOWED", registeredAt: at }],
    artifacts: [], evidence: [], facts: [], applicability: [], media: [],
  };
}
const ids = (kind: "fact" | "evidence") => kind + "-new";

test("adds a manager-entered lot fact as a candidate with explicit source evidence", () => {
  const result = addPassportFact({ passport: passport(), scope: "LOT", factKey: "property.area", subjectId: "lot-1", value: 42.6, unit: "м²", rationale: "Сверено с актуальной карточкой квартиры от 19.12.2026.", reviewerId: "manager-1", observedAt: at, createId: ids });
  assert.equal(result.fact.status, "CANDIDATE");
  assert.equal(result.fact.normalizedValue, 42.6);
  assert.equal(result.fact.extractionMethod, "MANUAL");
  assert.equal(result.fact.scope, "LOT");
  assert.equal(result.passport.evidence.at(-1)?.locatorKind, "MANUAL_CONFIRMATION");
  assert.match(result.passport.evidence.at(-1)?.excerpt ?? "", /карточкой квартиры/);
  assert.equal(result.validation.status, "NEEDS_REVIEW");
  assert.equal(passport().facts.length, 0, "source snapshot must remain immutable");
});

test("rejects cross-scope or unknown fact keys and subjects", () => {
  assert.throws(() => addPassportFact({ passport: passport(), scope: "COMPLEX", factKey: "property.area", subjectId: "complex-1", value: 42, rationale: "Источник", reviewerId: "manager-1", observedAt: at, createId: ids }), /недоступна/);
  assert.throws(() => addPassportFact({ passport: passport(), scope: "LOT", factKey: "property.area", subjectId: "building-1", value: 42, rationale: "Источник", reviewerId: "manager-1", observedAt: at, createId: ids }), /не найден/);
});

test("requires provenance, valid values and a registered operator source", () => {
  assert.throws(() => addPassportFact({ passport: passport(), scope: "LOT", factKey: "property.area", subjectId: "lot-1", value: "", rationale: " ", reviewerId: "manager-1", observedAt: at, createId: ids }), /значение|происхождение/);
  const noSource = passport(); noSource.sources = [];
  assert.throws(() => addPassportFact({ passport: noSource, scope: "LOT", factKey: "property.area", subjectId: "lot-1", value: 42, rationale: "Источник", reviewerId: "manager-1", observedAt: at, createId: ids }), /источник ручного подтверждения/);
});

test("allows the same canonical fact key at its explicitly declared building and lot scopes", () => {
  const building = addPassportFact({
    passport: passport(), scope: "BUILDING", factKey: "property.name",
    subjectId: "building-1", value: "Корпус 1А", rationale: "Сверено с документом застройщика.",
    reviewerId: "manager-1", observedAt: at, createId: (kind) => kind + "-building",
  });
  assert.equal(building.fact.scope, "BUILDING");
  assert.equal(building.fact.factKey, "property.name");
  const lot = addPassportFact({
    passport: passport(), scope: "LOT", factKey: "property.name",
    subjectId: "lot-1", value: "Однокомнатная квартира", rationale: "Сверено с карточкой лота.",
    reviewerId: "manager-1", observedAt: at, createId: (kind) => kind + "-lot",
  });
  assert.equal(lot.fact.scope, "LOT");
  assert.equal(lot.fact.factKey, "property.name");
});


test("allows an optional Avito new-development directory ID at complex or building scope as a candidate",()=>{
  const complex=addPassportFact({
    passport:passport(),scope:"COMPLEX",factKey:"avito.NewDevelopmentId",
    subjectId:"complex-1",value:"directory-123",
    rationale:"ID получен из справочника Avito для всего ЖК.",
    reviewerId:"manager-1",observedAt:at,createId:ids,
  });
  assert.equal(complex.fact.status,"CANDIDATE");
  assert.equal(complex.fact.scope,"COMPLEX");
  assert.equal(complex.fact.factKey,"avito.NewDevelopmentId");
  assert.equal(complex.fact.normalizedValue,"directory-123");

  const building=addPassportFact({
    passport:passport(),scope:"BUILDING",factKey:"avito.NewDevelopmentId",
    subjectId:"building-1",value:"section-456",
    rationale:"ID получен из справочника Avito для конкретного корпуса.",
    reviewerId:"manager-1",observedAt:at,createId:ids,
  });
  assert.equal(building.fact.status,"CANDIDATE");
  assert.equal(building.fact.scope,"BUILDING");
  assert.equal(building.fact.factKey,"avito.NewDevelopmentId");
  assert.equal(building.fact.normalizedValue,"section-456");
});
