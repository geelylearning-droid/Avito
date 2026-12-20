import assert from "node:assert/strict";
import test from "node:test";
import {
  validatePropertyPassportDraft,
  validatePropertyPassportVersion,
  type PropertyPassportDraft,
  type PropertyPassportVersion,
} from "../src/domain/property-passport.js";

const timestamp = "2026-12-18T12:00:00.000Z";

function draft(): PropertyPassportDraft {
  return {
    schemaVersion: "1.0",
    passportId: "passport-1",
    createdAt: timestamp,
    complex: { id: "complex-1", name: "ЖК Пример", city: "Воронеж" },
    buildings: [{ id: "building-1", complexId: "complex-1", name: "Корпус 1" }],
    lots: [{ id: "lot-1", buildingId: "building-1", unitReference: "1-1204" }],
    sources: [{
      id: "source-1",
      kind: "PROJECT_DOCUMENT",
      authority: "OFFICIAL_PROJECT_DOCUMENT",
      evidenceClass: "A",
      title: "Проектная декларация",
      url: "https://developer.example/project/declaration.pdf",
      accessStatus: "ALLOWED",
      registeredAt: timestamp,
    }],
    artifacts: [{
      id: "artifact-1",
      sourceId: "source-1",
      url: "https://developer.example/project/declaration.pdf",
      mediaType: "application/pdf",
      sha256: "a".repeat(64),
      byteSize: 1024,
      capturedAt: timestamp,
    }],
    evidence: [{
      id: "evidence-1",
      sourceId: "source-1",
      artifactId: "artifact-1",
      locatorKind: "PDF_PAGE",
      locator: "page:4/table:2/row:3",
      excerpt: "Срок ввода корпуса 1 — IV квартал 2027 года",
    }],
    facts: [{
      id: "fact-1",
      factKey: "building.handover",
      scope: "BUILDING",
      subjectId: "building-1",
      rawValue: "IV квартал 2027 года",
      normalizedValue: "2027-Q4",
      sourceId: "source-1",
      evidenceId: "evidence-1",
      status: "VERIFIED",
      extractionMethod: "DOCUMENT_PARSE",
      confidence: 0.99,
      observedAt: timestamp,
      effectiveAt: timestamp,
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
    media: [],
  };
}

test("accepts a structurally valid, evidence-backed passport draft", () => {
  const report = validatePropertyPassportDraft(draft());
  assert.equal(report.status, "VALID");
  assert.deepEqual(report.issues, []);
});

test("accepts explicit manager-approved applicability from a complex fact to a named lot", () => {
  const input = draft();
  const report = validatePropertyPassportDraft({
    ...input,
    schemaVersion: "1.1",
    facts: [{
      ...input.facts[0]!,
      factKey: "complex.courtyard",
      scope: "COMPLEX",
      subjectId: "complex-1",
    }],
    applicability: [{
      id: "applicability-1",
      factId: "fact-1",
      targetScope: "LOT",
      targetSubjectIds: ["lot-1"],
      evidenceId: "evidence-1",
      rationale: "В проектном документе прямо указано, что правило действует на весь ЖК, включая корпус 1 и квартиру 1-1204.",
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
  });
  assert.equal(report.status, "VALID");
  assert.deepEqual(report.issues, []);
});

test("blocks applicability that points outside the source complex hierarchy", () => {
  const input = draft();
  const report = validatePropertyPassportDraft({
    ...input,
    applicability: [{
      id: "applicability-1",
      factId: "fact-1",
      targetScope: "LOT",
      targetSubjectIds: ["lot-not-in-passport"],
      evidenceId: "evidence-1",
      rationale: "Заявлено для другой квартиры.",
      reviewedBy: "manager-1",
      reviewedAt: timestamp,
    }],
  });
  assert.equal(report.status, "BLOCKED");
  assert.ok(report.issues.some((issue) => issue.code === "fact_applicability_target_mismatch"));
});

test("requires a complete evidence-backed recheck attestation", () => {
  const input = draft();
  const incomplete = validatePropertyPassportDraft({
    ...input,
    facts: [{
      ...input.facts[0]!,
      checkedAt: timestamp,
      checkedBy: "manager-1",
    }],
  });
  assert.equal(incomplete.status, "BLOCKED");
  assert.ok(incomplete.issues.some((issue) => issue.code === "fact_recheck_attestation_incomplete"));

  const valid = validatePropertyPassportDraft({
    ...input,
    facts: [{
      ...input.facts[0]!,
      checkedAt: timestamp,
      checkedBy: "manager-1",
      checkEvidenceId: "evidence-1",
    }],
  });
  assert.equal(valid.status, "VALID");
});

test("blocks a lot that references a missing building", () => {
  const input = draft();
  const invalid = {
    ...input,
    lots: [{ ...input.lots[0]!, buildingId: "missing-building" }],
  };
  const report = validatePropertyPassportDraft(invalid);
  assert.equal(report.status, "BLOCKED");
  assert.ok(report.issues.some((issue) => issue.code === "lot_building_link_missing"));
});

test("blocks a fact whose scope does not match its subject", () => {
  const input = draft();
  const invalid = {
    ...input,
    facts: [{ ...input.facts[0]!, scope: "LOT" as const }],
  };
  const report = validatePropertyPassportDraft(invalid);
  assert.equal(report.status, "BLOCKED");
  assert.ok(report.issues.some((issue) => issue.code === "fact_scope_or_subject_invalid"));
});

test("requires source evidence to belong to the same source as the fact", () => {
  const input = draft();
  const invalid = {
    ...input,
    sources: [...input.sources, {
      ...input.sources[0]!,
      id: "source-2",
      title: "Дополнительный источник",
    }],
    evidence: [{ ...input.evidence[0]!, sourceId: "source-2" }],
  };
  const report = validatePropertyPassportDraft(invalid);
  assert.equal(report.status, "BLOCKED");
  assert.ok(report.issues.some((issue) => issue.code === "fact_evidence_mismatch"));
});

test("keeps candidate facts in human review instead of treating them as verified", () => {
  const input = draft();
  const invalid = {
    ...input,
    facts: [{ ...input.facts[0]!, status: "CANDIDATE" as const, reviewedBy: undefined, reviewedAt: undefined }],
  };
  const report = validatePropertyPassportDraft(invalid);
  assert.equal(report.status, "NEEDS_REVIEW");
  assert.ok(report.issues.some((issue) => issue.code === "fact_candidate_review"));
});

test("blocks a verified fact without reviewer attestation", () => {
  const input = draft();
  const invalid = {
    ...input,
    facts: [{ ...input.facts[0]!, reviewedBy: undefined, reviewedAt: undefined }],
  };
  const report = validatePropertyPassportDraft(invalid);
  assert.equal(report.status, "BLOCKED");
  assert.ok(report.issues.some((issue) => issue.code === "fact_review_attestation_missing"));
});

test("requires a label for visualizations", () => {
  const input = draft();
  const invalid = {
    ...input,
    media: [{
      id: "media-1",
      subjectScope: "COMPLEX" as const,
      subjectId: "complex-1",
      kind: "VISUALIZATION" as const,
      sourceId: "source-1",
      rightsStatus: "CONFIRMED" as const,
    }],
  };
  const report = validatePropertyPassportDraft(invalid);
  assert.equal(report.status, "NEEDS_REVIEW");
  assert.ok(report.issues.some((issue) => issue.code === "visualization_label_missing"));
});

test("surfaces media rights as an advisory owner decision", () => {
  const input = draft();
  const invalid = {
    ...input,
    media: [{
      id: "media-1",
      subjectScope: "COMPLEX" as const,
      subjectId: "complex-1",
      kind: "MASTER_PLAN" as const,
      sourceId: "source-1",
      rightsStatus: "DENIED" as const,
    }],
  };
  const report = validatePropertyPassportDraft(invalid);
  assert.equal(report.status, "NEEDS_REVIEW");
  assert.ok(report.issues.some((issue) => issue.code === "media_rights_not_confirmed" && issue.severity === "REVIEW"));
});


test("malformed optional media remains advisory and does not block the passport", () => {
  const input = draft();
  const report = validatePropertyPassportDraft({
    ...input,
    media: [{
      id: "media-optional",
      subjectScope: "LOT" as const,
      subjectId: "missing-lot",
      kind: "PRESENTATION" as const,
      sourceId: "missing-source",
      artifactId: "missing-artifact",
      rightsStatus: "UNKNOWN" as const,
      capturedAt: "not-a-date",
      leadMagnet: { deliverableSummary: "Подробная презентация ЖК" },
    }],
  });
  assert.equal(report.status, "NEEDS_REVIEW");
  for (const code of ["media_scope_or_source_invalid", "media_artifact_missing", "media_rights_not_confirmed", "media_date_invalid"]) {
    assert.ok(report.issues.some((issue) => issue.code === code && issue.severity === "REVIEW"), code);
  }
});

test("allows an explicitly unknown fact without inventing a normalized value", () => {
  const input = draft();
  const report = validatePropertyPassportDraft({
    ...input,
    facts: [{
      ...input.facts[0]!,
      status: "UNKNOWN",
      rawValue: null,
      normalizedValue: null,
      reviewedBy: undefined,
      reviewedAt: undefined,
    }],
  });
  assert.equal(report.status, "NEEDS_REVIEW");
  assert.ok(report.issues.some((issue) => issue.code === "fact_unknown_review"));
  assert.ok(!report.issues.some((issue) => issue.code === "fact_value_state_invalid"));
});

test("blocks an UNKNOWN fact that carries a normalized value", () => {
  const input = draft();
  const report = validatePropertyPassportDraft({
    ...input,
    facts: [{
      ...input.facts[0]!,
      status: "UNKNOWN",
      rawValue: null,
      normalizedValue: "2027-Q4",
      reviewedBy: undefined,
      reviewedAt: undefined,
    }],
  });
  assert.equal(report.status, "BLOCKED");
  assert.ok(report.issues.some((issue) => issue.code === "fact_value_state_invalid"));
});

test("blocks a non-unknown fact when its normalized value is missing", () => {
  const input = draft();
  const report = validatePropertyPassportDraft({
    ...input,
    facts: [{
      ...input.facts[0]!,
      normalizedValue: null,
    }],
  });
  assert.equal(report.status, "BLOCKED");
  assert.ok(report.issues.some((issue) => issue.code === "fact_value_state_invalid"));
});

test("accepts operator-uploaded artifacts by opaque internal storage reference", () => {
  const input = draft();
  const report = validatePropertyPassportDraft({
    ...input,
    sources: [{
      id: "source-1",
      kind: "OPERATOR",
      authority: "OPERATOR_CONFIRMATION",
      evidenceClass: "A",
      title: "Загруженная проектная декларация",
      accessStatus: "ALLOWED",
      registeredAt: timestamp,
    }],
    artifacts: [{
      id: "artifact-1",
      sourceId: "source-1",
      storageRef: "artifact:upload_123-abc",
      mediaType: "application/pdf",
      sha256: "b".repeat(64),
      byteSize: 2048,
      capturedAt: timestamp,
    }],
  });
  assert.equal(report.status, "VALID");
  assert.deepEqual(report.issues, []);
});

test("rejects ambiguous or unauthorized internal artifact references", () => {
  const input = draft();
  const bothLocators = validatePropertyPassportDraft({
    ...input,
    artifacts: [{
      ...input.artifacts[0]!,
      storageRef: "artifact:upload_123",
    }],
  });
  assert.ok(bothLocators.issues.some((issue) => issue.code === "artifact_metadata_invalid"));

  const externalSourceInternalRef = validatePropertyPassportDraft({
    ...input,
    artifacts: [{
      ...input.artifacts[0]!,
      url: undefined,
      storageRef: "artifact:upload_123",
    }],
  });
  assert.ok(externalSourceInternalRef.issues.some((issue) => issue.code === "artifact_metadata_invalid"));
});

test("validates an immutable approved passport snapshot with reviewer attestation", () => {
  const snapshot = draft();
  const version: PropertyPassportVersion = {
    id: "passport-version-1",
    passportId: "passport-1",
    version: 1,
    status: "APPROVED",
    snapshot,
    createdAt: timestamp,
    createdBy: "manager-1",
    approvedBy: "manager-2",
    approvedAt: timestamp,
  };
  const report = validatePropertyPassportVersion(version, timestamp);
  assert.equal(report.status, "VALID");
  assert.deepEqual(report.issues, []);
});

test("blocks approved passport versions without approval metadata or matching snapshot identity", () => {
  const snapshot = draft();
  const version: PropertyPassportVersion = {
    id: "passport-version-2",
    passportId: "different-passport",
    version: 0,
    status: "APPROVED",
    snapshot,
    createdAt: timestamp,
    createdBy: "manager-1",
  };
  const report = validatePropertyPassportVersion(version, timestamp);
  assert.equal(report.status, "BLOCKED");
  assert.ok(report.issues.some((issue) => issue.code === "passport_version_metadata_invalid"));
  assert.ok(report.issues.some((issue) => issue.code === "passport_version_identity_mismatch"));
  assert.ok(report.issues.some((issue) => issue.code === "passport_version_approval_missing"));
});
