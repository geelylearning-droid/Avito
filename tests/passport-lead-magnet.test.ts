import assert from "node:assert/strict";
import test from "node:test";
import type { PropertyPassportVersion } from "../src/domain/property-passport.js";
import { readyLeadMagnetsFromPassportVersion } from "../src/application/property/passport-lead-magnet.js";

const at = "2026-12-19T12:00:00.000Z";
function passport(status: "DRAFT" | "APPROVED" | "SUPERSEDED" = "APPROVED", mediaOverrides: Record<string, unknown> = {}): PropertyPassportVersion {
  return {
    id: "passport-version-2", passportId: "passport-1", version: 2, status,
    createdAt: at, createdBy: "manager", approvedBy: status === "APPROVED" ? "manager" : undefined,
    approvedAt: status === "APPROVED" ? at : undefined,
    snapshot: {
      schemaVersion: "1.1", passportId: "passport-1", createdAt: at,
      complex: { id: "complex-1", name: "ЖК Тест", city: "Воронеж" },
      buildings: [{ id: "building-1", complexId: "complex-1", name: "Корпус 1" }],
      lots: [{ id: "lot-1", buildingId: "building-1", unitReference: "Квартира 1" }],
      sources: [{ id: "source-1", kind: "OPERATOR", authority: "OPERATOR_CONFIRMATION", evidenceClass: "C", title: "Материал", accessStatus: "ALLOWED", registeredAt: at }],
      artifacts: [{ id: "artifact-1", sourceId: "source-1", storageRef: "artifact:artifact-1", mediaType: "application/pdf", sha256: "a".repeat(64), byteSize: 1024, capturedAt: at }],
      evidence: [], facts: [], applicability: [],
      media: [{
        id: "media-1", subjectScope: "COMPLEX", subjectId: "complex-1", kind: "PRESENTATION",
        sourceId: "source-1", artifactId: "artifact-1", rightsStatus: "CONFIRMED",
        rightsConfirmedBy: "manager", rightsConfirmedAt: at, displayLabel: "Презентация ЖК",
        leadMagnet: {
          ownerId: "operator-1", approvalStatus: "APPROVED", approvedBy: "manager", approvedAt: at, validUntil: "2026-12-31T23:59:59.999Z",
          deliveryChannels: ["AVITO_CHAT"], deliverableSummary: "Презентация с планировками и условиями покупки",
          sla: { duration: "15 минут", confirmedBy: "manager", confirmedAt: at, processRef: "ops/avito-chat/presentation-v1" },
        },
        ...mediaOverrides,
      }],
    },
  } as unknown as PropertyPassportVersion;
}

test("derives a production lead magnet from an exact approved passport snapshot", () => {
  const assets = readyLeadMagnetsFromPassportVersion(passport(), "lot-1", at);
  assert.equal(assets.length, 1);
  assert.equal(assets[0]?.kind, "PRESENTATION");
  assert.equal(assets[0]?.ready, true);
  assert.equal(assets[0]?.operationalEvidence?.passportVersionId, "passport-version-2");
  assert.equal(assets[0]?.operationalEvidence?.passportArtifactId, "artifact-1");
  assert.equal(assets[0]?.operationalEvidence?.approvedBy, "manager");
  assert.equal(assets[0]?.operationalEvidence?.rightsStatus, "CONFIRMED");
  assert.deepEqual(assets[0]?.operationalEvidence?.deliveryChannels, ["AVITO_CHAT"]);
});

test("does not expose video media as the primary NEW_BUILD offer", () => {
  assert.deepEqual(readyLeadMagnetsFromPassportVersion(passport("APPROVED", { kind: "VIDEO" }), "lot-1", at), []);
});

test("prefers an exact-lot presentation over a complex-level presentation", () => {
  const base = passport();
  const complexMedia = base.snapshot.media[0]!;
  const lotMedia = { ...complexMedia, id: "media-lot", subjectScope: "LOT" as const, subjectId: "lot-1", artifactId: "artifact-lot", displayLabel: "Презентация для конкретной квартиры" };
  const version = { ...base, snapshot: { ...base.snapshot, media: [complexMedia, lotMedia], artifacts: [...base.snapshot.artifacts, { ...base.snapshot.artifacts[0]!, id: "artifact-lot", storageRef: "artifact:artifact-lot" }] } } as unknown as PropertyPassportVersion;
  const assets = readyLeadMagnetsFromPassportVersion(version, "lot-1", at);
  assert.equal(assets[0]?.operationalEvidence?.passportMediaId, "media-lot");
});

test("uses an explicitly attested presentation from a DRAFT passport without passport-wide approval", () => {
  const draftAssets = readyLeadMagnetsFromPassportVersion(passport("DRAFT"), "lot-1", at);
  assert.equal(draftAssets.length, 1);
  assert.equal(draftAssets[0]?.kind, "PRESENTATION");
  assert.deepEqual(readyLeadMagnetsFromPassportVersion(passport("SUPERSEDED"), "lot-1", at), []);
  assert.deepEqual(readyLeadMagnetsFromPassportVersion(passport("APPROVED", {
    rightsConfirmedBy: undefined, rightsConfirmedAt: undefined,
  }), "lot-1", at), []);
  assert.deepEqual(readyLeadMagnetsFromPassportVersion(passport("APPROVED", {
    rightsConfirmedBy: undefined, rightsConfirmedAt: undefined,
  }), "lot-1", at), []);
  assert.deepEqual(readyLeadMagnetsFromPassportVersion(passport("APPROVED", {
    leadMagnet: {
      ownerId: "operator-1", approvalStatus: "APPROVED", validUntil: "2026-12-18T23:59:59.999Z",
      deliveryChannels: ["AVITO_CHAT"], deliverableSummary: "Материал",
      sla: { duration: "15 минут", confirmedBy: "manager", confirmedAt: at, processRef: "ops/v1" },
    },
  }), "lot-1", at), []);
});
