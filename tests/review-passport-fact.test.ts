import assert from "node:assert/strict";
import test from "node:test";
import type { PropertyPassportDraft } from "../src/domain/property-passport.js";
import { reviewPassportFact } from "../src/application/property/review-passport-fact.js";

const at = "2026-12-18T16:00:00.000Z";

function passport(): PropertyPassportDraft {
  return {
    schemaVersion: "1.1",
    passportId: "passport-1",
    createdAt: at,
    complex: { id: "complex-1", name: "ЖК Пример", city: "Воронеж" },
    buildings: [{ id: "building-1", complexId: "complex-1", name: "Корпус 1" }],
    lots: [{ id: "lot-1", buildingId: "building-1", unitReference: "1-1204" }],
    sources: [
      {
        id: "source-project",
        kind: "PROJECT_DOCUMENT",
        authority: "OFFICIAL_PROJECT_DOCUMENT",
        evidenceClass: "A",
        title: "Проектная декларация",
        url: "https://developer.example/project/declaration",
        accessStatus: "ALLOWED",
        registeredAt: at,
      },
      {
        id: "source-operator",
        kind: "OPERATOR",
        authority: "OPERATOR_CONFIRMATION",
        evidenceClass: "A",
        title: "Подтверждение менеджера",
        accessStatus: "ALLOWED",
        registeredAt: at,
      },
    ],
    artifacts: [{
      id: "artifact-1",
      sourceId: "source-project",
      url: "https://developer.example/project/declaration",
      mediaType: "application/pdf",
      sha256: "a".repeat(64),
      byteSize: 10,
      capturedAt: at,
    }],
    evidence: [{
      id: "evidence-1",
      sourceId: "source-project",
      artifactId: "artifact-1",
      locatorKind: "PDF_PAGE",
      locator: "page:1",
      excerpt: "Срок ввода — IV квартал 2027 года",
    }],
    facts: [{
      id: "fact-1",
      factKey: "building.handover",
      scope: "BUILDING",
      subjectId: "building-1",
      rawValue: "IV квартал 2027 года",
      normalizedValue: "2027-Q4",
      sourceId: "source-project",
      evidenceId: "evidence-1",
      status: "CANDIDATE",
      extractionMethod: "DOCUMENT_PARSE",
      confidence: 0.9,
      observedAt: at,
    }],
    applicability: [],
    media: [],
  };
}

test("manager approval promotes a candidate only with an allowed source and reviewer attestation", () => {
  const result = reviewPassportFact({
    passport: passport(),
    factId: "fact-1",
    decision: { action: "APPROVE" },
    reviewerId: "manager-1",
    reviewedAt: at,
    createId: (kind) => kind + "-new",
  });
  assert.equal(result.reviewedFact.status, "VERIFIED");
  assert.equal(result.reviewedFact.reviewedBy, "manager-1");
  assert.equal(result.validation.status, "VALID");
  assert.equal(passport().facts[0]?.status, "CANDIDATE");
});

test("manager rejection preserves the observation and records the decision", () => {
  const result = reviewPassportFact({
    passport: passport(),
    factId: "fact-1",
    decision: { action: "REJECT", rationale: "Значение относится к другому корпусу." },
    reviewerId: "manager-1",
    reviewedAt: at,
    createId: (kind) => kind + "-new",
  });
  assert.equal(result.reviewedFact.status, "REJECTED");
  assert.equal(result.reviewedFact.reviewedBy, "manager-1");
  assert.equal(result.reviewedFact.reviewRationale, "Значение относится к другому корпусу.");
  assert.equal(result.passport.facts.length, 1);
  assert.equal(result.validation.status, "VALID");
});

test("correction rejects the old observation and appends a separately evidenced manual fact", () => {
  const result = reviewPassportFact({
    passport: passport(),
    factId: "fact-1",
    decision: { action: "CORRECT", value: "2028-Q1", rationale: "Менеджер сверил с актуальной проектной декларацией." },
    reviewerId: "manager-1",
    reviewedAt: at,
    createId: (kind) => kind === "fact" ? "fact-corrected" : "evidence-correction",
  });
  assert.equal(result.reviewedFact.status, "REJECTED");
  assert.equal(result.correctedFact?.status, "OPERATOR_CONFIRMED");
  assert.equal(result.correctedFact?.normalizedValue, "2028-Q1");
  assert.equal(result.correctedFact?.extractionMethod, "MANUAL");
  assert.equal(result.passport.evidence.at(-1)?.locatorKind, "MANUAL_CONFIRMATION");
  assert.equal(result.validation.status, "VALID");
});

test("volatile offer correction stays candidate until a separate current recheck and approval", () => {
  const base = passport();
  const input: PropertyPassportDraft = {
    ...base,
    facts: base.facts.map((fact) => ({
      ...fact,
      factKey: "property.price",
      scope: "LOT",
      subjectId: "lot-1",
      rawValue: 9_500_000,
      normalizedValue: 9_500_000,
      sourceId: "source-operator",
      evidenceId: "evidence-operator",
    })),
    evidence: [...base.evidence, {
      id: "evidence-operator",
      sourceId: "source-operator",
      locatorKind: "MANUAL_CONFIRMATION",
      locator: "manager-entry:fact-1",
      excerpt: "Цена сверена с актуальной карточкой квартиры.",
    }],
  };

  const corrected = reviewPassportFact({
    passport: input,
    factId: "fact-1",
    decision: { action: "CORRECT", value: 9_600_000, rationale: "Исправлено по актуальной карточке квартиры." },
    reviewerId: "manager-1",
    reviewedAt: at,
    createId: (kind) => kind === "fact" ? "fact-price-corrected" : "evidence-price-correction",
  });
  assert.equal(corrected.reviewedFact.status, "REJECTED");
  assert.equal(corrected.correctedFact?.status, "CANDIDATE");
  assert.equal(corrected.correctedFact?.reviewedBy, undefined);
  assert.equal(corrected.validation.status, "NEEDS_REVIEW");

  const rechecked = reviewPassportFact({
    passport: corrected.passport,
    factId: "fact-price-corrected",
    decision: { action: "RECHECK", rationale: "Цена повторно сверена с доступным источником." },
    reviewerId: "manager-1",
    reviewedAt: at,
    createId: () => "evidence-price-recheck",
  });
  assert.equal(rechecked.reviewedFact.status, "CANDIDATE");
  assert.equal(rechecked.reviewedFact.checkedAt, at);

  const approved = reviewPassportFact({
    passport: rechecked.passport,
    factId: "fact-price-corrected",
    decision: { action: "APPROVE" },
    reviewerId: "manager-1",
    reviewedAt: at,
    createId: () => "unused",
  });
  assert.equal(approved.reviewedFact.status, "OPERATOR_CONFIRMED");
  assert.equal(approved.reviewedFact.checkEvidenceId, "evidence-price-recheck");
  assert.equal(approved.validation.status, "VALID");
});

test("approval is blocked when the source authority cannot confirm the field", () => {
  const input = passport();
  input.sources = input.sources.map((source) => source.id === "source-project"
    ? { ...source, authority: "SECONDARY" as const }
    : source);
  assert.throws(() => reviewPassportFact({
    passport: input,
    factId: "fact-1",
    decision: { action: "APPROVE" },
    reviewerId: "manager-1",
    reviewedAt: at,
    createId: (kind) => kind + "-new",
  }), /не имеет полномочий/);
});

test("correction requires a non-empty rationale", () => {
  assert.throws(() => reviewPassportFact({
    passport: passport(),
    factId: "fact-1",
    decision: { action: "CORRECT", value: "2028-Q1", rationale: " " },
    reviewerId: "manager-1",
    reviewedAt: at,
    createId: (kind) => kind + "-new",
  }), /основание решения/);
});

test("manager recheck records checkedAt, checkedBy and linked evidence without promoting a candidate", () => {
  const result = reviewPassportFact({
    passport: passport(),
    factId: "fact-1",
    decision: { action: "RECHECK", rationale: "Сверено с актуальной проектной декларацией." },
    reviewerId: "manager-1",
    reviewedAt: at,
    createId: (kind) => kind === "evidence" ? "evidence-recheck" : "fact-recheck",
  });
  assert.equal(result.reviewedFact.status, "CANDIDATE");
  assert.equal(result.reviewedFact.checkedAt, at);
  assert.equal(result.reviewedFact.checkedBy, "manager-1");
  assert.equal(result.reviewedFact.checkEvidenceId, "evidence-recheck");
  assert.equal(result.passport.evidence.at(-1)?.sourceId, "source-project");
  assert.equal(result.validation.status, "NEEDS_REVIEW");
});
