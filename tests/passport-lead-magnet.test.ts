import assert from "node:assert/strict";
import test from "node:test";
import type { PropertyPassportVersion } from "../src/domain/property-passport.js";
import { readyLeadMagnetsFromPassportVersion } from "../src/application/property/passport-lead-magnet.js";

const at = "2026-12-19T12:00:00.000Z";
function passport(status: "DRAFT" | "APPROVED" | "SUPERSEDED" = "DRAFT", mediaOverrides: Record<string, unknown> = {}): PropertyPassportVersion {
  return {
    id: "passport-version-2", passportId: "passport-1", version: 2, status,
    createdAt: at, createdBy: "owner",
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
        sourceId: "source-1", artifactId: "artifact-1", rightsStatus: "UNKNOWN",
        displayLabel: "Подробная презентация ЖК",
        leadMagnet: { deliverableSummary: "Презентация ЖК с планировками и условиями покупки" },
        ...mediaOverrides,
      }],
    },
  } as unknown as PropertyPassportVersion;
}

test("owner-attached presentation is usable from a DRAFT passport without separate approval or SLA", () => {
  const assets = readyLeadMagnetsFromPassportVersion(passport(), "lot-1", at);
  assert.equal(assets.length, 1);
  assert.equal(assets[0]?.kind, "PRESENTATION");
  assert.equal(assets[0]?.ready, true);
  assert.equal(assets[0]?.approved, true);
  assert.equal(assets[0]?.deliverable, true);
  assert.equal(assets[0]?.deliverableSummary, "Презентация ЖК с планировками и условиями покупки");
  assert.equal(assets[0]?.deliverySla, undefined);
  assert.equal(assets[0]?.operationalEvidence?.passportVersionId, "passport-version-2");
  assert.equal(assets[0]?.operationalEvidence?.passportArtifactId, "artifact-1");
});

test("owner-selected video and presentation assets can both be primary lead magnets", () => {
  const video = readyLeadMagnetsFromPassportVersion(passport("DRAFT", { kind: "VIDEO" }), "lot-1", at);
  assert.equal(video[0]?.kind, "VIDEO");
  assert.deepEqual(readyLeadMagnetsFromPassportVersion(passport("DRAFT", { leadMagnet: undefined }), "lot-1", at), []);
});

test("prefers an exact-lot presentation over a complex-level presentation", () => {
  const base = passport();
  const complexMedia = base.snapshot.media[0]!;
  const lotMedia = { ...complexMedia, id: "media-lot", subjectScope: "LOT" as const, subjectId: "lot-1", artifactId: "artifact-lot", displayLabel: "Презентация для конкретной квартиры" };
  const version = { ...base, snapshot: { ...base.snapshot, media: [complexMedia, lotMedia], artifacts: [...base.snapshot.artifacts, { ...base.snapshot.artifacts[0]!, id: "artifact-lot", storageRef: "artifact:artifact-lot" }] } } as unknown as PropertyPassportVersion;
  const assets = readyLeadMagnetsFromPassportVersion(version, "lot-1", at);
  assert.equal(assets[0]?.operationalEvidence?.passportMediaId, "media-lot");
});

test("document payment calculations and other-kind neighborhood guides retain their declared lead-magnet types", () => {
  const payment = readyLeadMagnetsFromPassportVersion(passport("DRAFT", {
    kind: "DOCUMENT",
    displayLabel: "Расчёт платежа",
  }), "lot-1", at);
  assert.equal(payment[0]?.kind, "PAYMENT_CALCULATION");
  const guide = readyLeadMagnetsFromPassportVersion(passport("DRAFT", {
    kind: "OTHER",
    displayLabel: "Гид по району",
    leadMagnet: { deliverableSummary: "Гид по району с проверенными объектами инфраструктуры", primary: true },
  }), "lot-1", at);
  assert.equal(guide[0]?.kind, "NEIGHBORHOOD_GUIDE");
});

test("superseded passport snapshots cannot supply a presentation offer", () => {
  assert.deepEqual(readyLeadMagnetsFromPassportVersion(passport("SUPERSEDED"), "lot-1", at), []);
});


test("explicit owner selection overrides legacy and less-specific presentation candidates", () => {
  const base = passport();
  const legacyMedia = { ...base.snapshot.media[0]!, leadMagnet: { ...base.snapshot.media[0]!.leadMagnet!, primary: false } };
  const selectedMedia = {
    ...base.snapshot.media[0]!,
    id: "media-owner-selected",
    artifactId: "artifact-owner-selected",
    displayLabel: "Выбранная владельцем презентация",
    leadMagnet: {
      ...base.snapshot.media[0]!.leadMagnet!,
      primary: true,
      deliverableSummary: "Подробная презентация с выбранными владельцем условиями покупки",
    },
  };
  const version = {
    ...base,
    snapshot: {
      ...base.snapshot,
      media: [legacyMedia, selectedMedia],
      artifacts: [
        ...base.snapshot.artifacts,
        { ...base.snapshot.artifacts[0]!, id: "artifact-owner-selected", storageRef: "artifact:owner-selected" },
      ],
    },
  } as unknown as PropertyPassportVersion;

  const assets = readyLeadMagnetsFromPassportVersion(version, "lot-1", at);
  assert.equal(assets.length, 1);
  assert.equal(assets[0]?.operationalEvidence?.passportMediaId, "media-owner-selected");
  assert.equal(assets[0]?.title, "Выбранная владельцем презентация");
  assert.equal(assets[0]?.deliverableSummary, "Подробная презентация с выбранными владельцем условиями покупки");
});
