import assert from "node:assert/strict";
import test from "node:test";
import type { PropertyPassportDraft } from "../src/domain/property-passport.js";
import { updatePassportFactApplicability } from "../src/application/property/update-passport-fact-applicability.js";

const at = "2026-12-18T16:00:00.000Z";
function draft(): PropertyPassportDraft {
  return {
    schemaVersion: "1.1", passportId: "passport-1", createdAt: at,
    complex: { id: "complex-1", name: "ЖК Пример", city: "Воронеж" },
    buildings: [
      { id: "building-1", complexId: "complex-1", name: "Корпус 1" },
      { id: "building-2", complexId: "complex-1", name: "Корпус 2" },
    ],
    lots: [
      { id: "lot-1", buildingId: "building-1", unitReference: "1-1204" },
      { id: "lot-2", buildingId: "building-2", unitReference: "2-1301" },
    ],
    sources: [{ id: "source-1", kind: "PROJECT_DOCUMENT", authority: "OFFICIAL_PROJECT_DOCUMENT", evidenceClass: "A", title: "Проектная декларация", url: "https://developer.example/declaration", accessStatus: "ALLOWED", registeredAt: at }],
    artifacts: [],
    evidence: [{ id: "evidence-1", sourceId: "source-1", locatorKind: "TEXT_EXCERPT", locator: "paragraph:1", excerpt: "Двор без машин" }],
    facts: [{ id: "fact-1", factKey: "complex.courtyard", scope: "COMPLEX", subjectId: "complex-1", rawValue: "Двор без машин", normalizedValue: "Двор без машин", sourceId: "source-1", evidenceId: "evidence-1", status: "VERIFIED", extractionMethod: "DOCUMENT_PARSE", confidence: 1, observedAt: at, reviewedBy: "manager-1", reviewedAt: at }],
    applicability: [], media: [],
  };
}
test("creates explicit finite applicability with linked evidence and reviewer attestation", () => {
  const result = updatePassportFactApplicability({
    passport: draft(),
    decision: { action: "CREATE", factId: "fact-1", targetScope: "BUILDING", targetSubjectIds: ["building-1"], rationale: "В документе указано, что правило относится к обоим корпусам." },
    reviewerId: "manager-1", reviewedAt: at, createId: (() => { let n=0; return () => "new-" + ++n; })(),
  });
  assert.equal(result.passport.applicability?.length, 1);
  assert.deepEqual(result.applicability?.targetSubjectIds, ["building-1"]);
  assert.equal(result.passport.evidence.at(-1)?.sourceId, "source-1");
});
test("rejects targets outside the source fact hierarchy", () => {
  const input = draft();
  input.facts = [{ ...input.facts[0]!, scope: "BUILDING", subjectId: "building-1" }];
  assert.throws(() => updatePassportFactApplicability({
    passport: input,
    decision: { action: "CREATE", factId: "fact-1", targetScope: "LOT", targetSubjectIds: ["lot-2"], rationale: "Нельзя применить к квартире в другом корпусе." },
    reviewerId: "manager-1", reviewedAt: at, createId: (() => { let n=0; return () => "new-" + ++n; })(),
  }), /иерархии/);
});
test("cannot propagate lot facts", () => {
  const input = draft();
  input.facts = [{ ...input.facts[0]!, id: "lot-fact", scope: "LOT", subjectId: "lot-1" }];
  assert.throws(() => updatePassportFactApplicability({
    passport: input,
    decision: { action: "CREATE", factId: "lot-fact", targetScope: "LOT", targetSubjectIds: ["lot-2"], rationale: "test" },
    reviewerId: "manager-1", reviewedAt: at, createId: () => "new-id",
  }), /нельзя распространять/);
});
test("revocation removes applicability only from the new snapshot", () => {
  const created = updatePassportFactApplicability({
    passport: draft(),
    decision: { action: "CREATE", factId: "fact-1", targetScope: "BUILDING", targetSubjectIds: ["building-1"], rationale: "Подтверждено для корпуса 1." },
    reviewerId: "manager-1", reviewedAt: at, createId: (() => { let n=0; return () => "new-" + ++n; })(),
  });
  const result = updatePassportFactApplicability({
    passport: created.passport,
    decision: { action: "REVOKE", applicabilityId: created.applicability!.id, rationale: "Появилось уточнение в новой декларации." },
    reviewerId: "manager-1", reviewedAt: at, createId: () => "unused",
  });
  assert.equal(result.passport.applicability?.length, 0);
  assert.equal(created.passport.applicability?.length, 1);
  assert.equal(result.passport.evidence.at(-1)?.locator, "manager-applicability-revocation:" + created.applicability!.id);
  assert.equal(result.passport.evidence.at(-1)?.excerpt, "Появилось уточнение в новой декларации.");
});

test("allows building-to-lot applicability only for lots in that building", () => {
  const input = draft();
  input.facts = [{ ...input.facts[0]!, scope: "BUILDING", subjectId: "building-1", factKey: "building.ceiling_height" }];
  const result = updatePassportFactApplicability({
    passport: input,
    decision: { action: "CREATE", factId: "fact-1", targetScope: "LOT", targetSubjectIds: ["lot-1"], rationale: "Параметр корпуса распространяется на квартиру в этом корпусе." },
    reviewerId: "manager-1", reviewedAt: at, createId: (() => { let n=0; return () => "building-lot-" + ++n; })(),
  });
  assert.deepEqual(result.applicability?.targetSubjectIds, ["lot-1"]);
  assert.equal(result.passport.applicability?.length, 1);
});
test("rejects unavailable source and duplicate target IDs", () => {
  const input = draft();
  input.sources = input.sources.map(source => ({ ...source, accessStatus: "RESTRICTED" as const }));
  assert.throws(() => updatePassportFactApplicability({
    passport: input,
    decision: { action: "CREATE", factId: "fact-1", targetScope: "BUILDING", targetSubjectIds: ["building-1"], rationale: "Причина." },
    reviewerId: "manager-1", reviewedAt: at, createId: () => "new",
  }), /доступный зарегистрированный источник/);
  const available = draft();
  assert.throws(() => updatePassportFactApplicability({
    passport: available,
    decision: { action: "CREATE", factId: "fact-1", targetScope: "BUILDING", targetSubjectIds: ["building-1", "building-1"], rationale: "Причина." },
    reviewerId: "manager-1", reviewedAt: at, createId: (() => { let n=0; return () => "dup-" + ++n; })(),
  }), /без повторов/);
});

test("cannot create applicability from an unapproved candidate fact", () => {
  const input = draft();
  input.facts = [{ ...input.facts[0]!, status: "CANDIDATE" }];
  assert.throws(() => updatePassportFactApplicability({
    passport: input,
    decision: { action: "CREATE", factId: "fact-1", targetScope: "BUILDING", targetSubjectIds: ["building-1"], rationale: "Менеджер ещё не подтвердил факт." },
    reviewerId: "manager-1", reviewedAt: at, createId: (() => { let n=0; return () => "candidate-" + ++n; })(),
  }), /только подтверждённому факту/);
});
test("rejects invalid applicability date ranges", () => {
  assert.throws(() => updatePassportFactApplicability({
    passport: draft(),
    decision: { action: "CREATE", factId: "fact-1", targetScope: "BUILDING", targetSubjectIds: ["building-1"], rationale: "Проверка дат.", effectiveAt: "2026-12-20T00:00:00Z", expiresAt: "2026-12-19T00:00:00Z" },
    reviewerId: "manager-1", reviewedAt: at, createId: (() => { let n=0; return () => "date-" + ++n; })(),
  }), /позже даты начала/);
});
