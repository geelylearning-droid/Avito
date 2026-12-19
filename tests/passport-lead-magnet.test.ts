import assert from "node:assert/strict";
import test from "node:test";
import type { PropertyPassportVersion } from "../src/domain/property-passport.js";
import { buildPassportLeadMagnetAttestation } from "../src/application/content/passport-lead-magnet.js";

const confirmedAt = "2026-12-19T12:00:00.000Z";
function approvedPassport(overrides: Record<string, unknown> = {}): PropertyPassportVersion {
  return {
    id: "passport-version-2",
    passportId: "passport-1",
    version: 2,
    status: "APPROVED",
    createdAt: confirmedAt,
    createdBy: "manager",
    approvedBy: "manager",
    approvedAt: confirmedAt,
    snapshot: {
      passportId: "passport-1",
      complex: { id: "complex-1", name: "ЖК Тест", city: "Воронеж" },
      buildings: [],
      lots: [],
      sources: [{ id: "source-1" }],
      artifacts: [{
        id: "artifact-1", sourceId: "source-1", storageRef: "internal/presentation-1",
        mediaType: "application/pdf", sha256: "a".repeat(64), byteSize: 1024, capturedAt: confirmedAt,
      }],
      media: [{
        id: "media-1", subjectScope: "COMPLEX", subjectId: "complex-1", kind: "PRESENTATION",
        sourceId: "source-1", artifactId: "artifact-1", rightsStatus: "CONFIRMED", rightsConfirmedBy: "manager", rightsConfirmedAt: confirmedAt, displayLabel: "Презентация ЖК",
      }],
      facts: [], evidence: [], applicability: [], schemaVersion: "1.1", createdAt: confirmedAt,
      ...overrides,
    },
  } as unknown as PropertyPassportVersion;
}

const input = {
  mediaId: "media-1",
  ownerId: "operator-1",
  deliverableSummary: "Презентация с планировками и условиями покупки",
  slaDuration: "15 минут",
  slaProcessRef: "ops/avito-chat/presentation-v1",
  validUntil: "2026-12-31",
  approved: true,
  confirmedBy: "operator-1",
  confirmedAt,
};

test("builds a lead magnet from an exact approved passport media/artifact pair", () => {
  const asset = buildPassportLeadMagnetAttestation(approvedPassport(), input);
  assert.equal(asset.kind, "PRESENTATION");
  assert.equal(asset.ready, true);
  assert.equal(asset.operationalEvidence?.passportVersionId, "passport-version-2");
  assert.equal(asset.operationalEvidence?.passportVersion, 2);
  assert.equal(asset.operationalEvidence?.passportArtifactId, "artifact-1");
  assert.equal(asset.operationalEvidence?.approvedBy, "operator-1");
  assert.deepEqual(asset.operationalEvidence?.deliveryChannels, ["AVITO_CHAT"]);
});

test("rejects draft passports and assets without explicit manager approval", () => {
  assert.throws(() => buildPassportLeadMagnetAttestation({
    ...approvedPassport(), status: "DRAFT",
  }, input), /утверждённой менеджером версии/);
  assert.throws(() => buildPassportLeadMagnetAttestation(approvedPassport(), {
    ...input, approved: false,
  }), /явно подтвердить готовность/);
});

test("rejects media without confirmed rights or a source-matched artifact", () => {
  const noRights = approvedPassport({
    media: [{ id: "media-1", subjectScope: "COMPLEX", subjectId: "complex-1", kind: "PRESENTATION", sourceId: "source-1", artifactId: "artifact-1", rightsStatus: "PENDING" }],
  });
  assert.throws(() => buildPassportLeadMagnetAttestation(noRights, input), /Права на материал не подтверждены/);
  const mismatch = approvedPassport({
    artifacts: [{ id: "artifact-1", sourceId: "other-source", storageRef: "internal/presentation-1", mediaType: "application/pdf", sha256: "a".repeat(64), byteSize: 1024, capturedAt: confirmedAt }],
  });
  assert.throws(() => buildPassportLeadMagnetAttestation(mismatch, input), /не найден в этой версии/);
});

test("rejects expired or incomplete delivery commitments", () => {
  assert.throws(() => buildPassportLeadMagnetAttestation(approvedPassport(), {
    ...input, validUntil: "2026-12-18",
  }), /срок действия/);
  assert.throws(() => buildPassportLeadMagnetAttestation(approvedPassport(), {
    ...input, ownerId: " ",
  }), /ответственного/);
});
