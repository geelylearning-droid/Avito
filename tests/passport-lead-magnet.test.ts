import assert from "node:assert/strict";
import test from "node:test";
import type { PropertyPassportVersion } from "../src/domain/property-passport.js";
import { ownerSelectedLeadMagnetsFromPassportVersion } from "../src/application/property/passport-lead-magnet.js";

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

test("legacy attached presentation without explicit owner selection is not auto-selected", () => {
  const assets = ownerSelectedLeadMagnetsFromPassportVersion(passport(), "lot-1", at);
  assert.deepEqual(assets, [], "the owner must explicitly select an offer; legacy attachment alone is not consent");
});

test("owner-selected video and presentation assets can both be primary lead magnets", () => {
  const video = ownerSelectedLeadMagnetsFromPassportVersion(passport("DRAFT", { kind: "VIDEO", leadMagnet: { deliverableSummary: "Видеообзор входной группы", primary: true } }), "lot-1", at);
  assert.equal(video[0]?.kind, "VIDEO");
  assert.deepEqual(ownerSelectedLeadMagnetsFromPassportVersion(passport("DRAFT", { leadMagnet: undefined }), "lot-1", at), []);
});

test("an explicitly selected lot offer overrides an unselected complex-level attachment", () => {
  const base = passport();
  const complexMedia = base.snapshot.media[0]!;
  const lotMedia = { ...complexMedia, id: "media-lot", subjectScope: "LOT" as const, subjectId: "lot-1", artifactId: "artifact-lot", displayLabel: "Презентация для конкретной квартиры", leadMagnet: { ...complexMedia.leadMagnet!, primary: true } };
  const version = { ...base, snapshot: { ...base.snapshot, media: [complexMedia, lotMedia], artifacts: [...base.snapshot.artifacts, { ...base.snapshot.artifacts[0]!, id: "artifact-lot", storageRef: "artifact:artifact-lot" }] } } as unknown as PropertyPassportVersion;
  const assets = ownerSelectedLeadMagnetsFromPassportVersion(version, "lot-1", at);
  assert.equal(assets[0]?.operationalEvidence?.passportMediaId, "media-lot");
});

test("an unavailable owner-selected asset never falls back to another attached offer", () => {
  const base = passport();
  const fallback = { ...base.snapshot.media[0]!, id: "media-fallback", leadMagnet: { ...base.snapshot.media[0]!.leadMagnet!, primary: false } };
  const selected = {
    ...base.snapshot.media[0]!,
    id: "media-selected-unavailable",
    artifactId: "artifact-selected-unavailable",
    displayLabel: "Выбранный владельцем видеообзор",
    kind: "VIDEO" as const,
    leadMagnet: { ...base.snapshot.media[0]!.leadMagnet!, primary: true },
  };
  const version = {
    ...base,
    snapshot: {
      ...base.snapshot,
      media: [fallback, selected],
      artifacts: [
        ...base.snapshot.artifacts,
        { ...base.snapshot.artifacts[0]!, id: "artifact-selected-unavailable", sha256: "invalid-digest" },
      ],
    },
  } as unknown as PropertyPassportVersion;
  const selectedOffer = ownerSelectedLeadMagnetsFromPassportVersion(version, "lot-1", at);
  assert.equal(selectedOffer.length, 1, "the owner-selected offer must still reach copy generation");
  assert.equal(selectedOffer[0]?.title, "Выбранный владельцем видеообзор");
  assert.equal(selectedOffer[0]?.ready, false);
  assert.equal(selectedOffer[0]?.approved, false);
  assert.equal(selectedOffer[0]?.deliverable, false);
});

test("an explicitly selected asset without an owner-provided title is not fabricated into an offer", () => {
  const assets = ownerSelectedLeadMagnetsFromPassportVersion(passport("DRAFT", {
    displayLabel: "   ",
    leadMagnet: { deliverableSummary: "Подробная презентация с планировками", primary: true },
  }), "lot-1", at);
  assert.deepEqual(assets, []);
});

test("document payment calculations and other-kind neighborhood guides retain their declared lead-magnet types", () => {
  const payment = ownerSelectedLeadMagnetsFromPassportVersion(passport("DRAFT", {
    kind: "DOCUMENT",
    displayLabel: "Расчёт платежа",
    leadMagnet: { deliverableSummary: "Персональный расчёт платежа по программе", primary: true },
  }), "lot-1", at);
  assert.equal(payment[0]?.kind, "PAYMENT_CALCULATION");
  const guide = ownerSelectedLeadMagnetsFromPassportVersion(passport("DRAFT", {
    kind: "OTHER",
    displayLabel: "Гид по району",
    leadMagnet: { deliverableSummary: "Гид по району с проверенными объектами инфраструктуры", primary: true },
  }), "lot-1", at);
  assert.equal(guide[0]?.kind, "NEIGHBORHOOD_GUIDE");
});

test("superseded passport snapshots cannot supply a presentation offer", () => {
  assert.deepEqual(ownerSelectedLeadMagnetsFromPassportVersion(passport("SUPERSEDED"), "lot-1", at), []);
});


test("ambiguous multiple primary offers at the same scope fail closed", () => {
  const base = passport();
  const first = { ...base.snapshot.media[0]!, leadMagnet: { ...base.snapshot.media[0]!.leadMagnet!, primary: true } };
  const second = { ...first, id: "media-second-primary", artifactId: "artifact-second-primary", displayLabel: "Второй выбранный материал" };
  const version = {
    ...base,
    snapshot: {
      ...base.snapshot,
      media: [first, second],
      artifacts: [...base.snapshot.artifacts, { ...base.snapshot.artifacts[0]!, id: "artifact-second-primary", storageRef: "artifact:artifact-second-primary" }],
    },
  } as unknown as PropertyPassportVersion;
  assert.deepEqual(ownerSelectedLeadMagnetsFromPassportVersion(version, "lot-1", at), []);
});

test("explicit lot-level primary offer overrides an explicit complex-level default", () => {
  const base = passport();
  const complexSelected = { ...base.snapshot.media[0]!, leadMagnet: { ...base.snapshot.media[0]!.leadMagnet!, primary: true } };
  const lotSelected = {
    ...base.snapshot.media[0]!,
    id: "media-lot-selected",
    subjectScope: "LOT" as const,
    subjectId: "lot-1",
    artifactId: "artifact-lot-selected",
    displayLabel: "Выбранный материал для квартиры",
    leadMagnet: { ...base.snapshot.media[0]!.leadMagnet!, primary: true },
  };
  const version = {
    ...base,
    snapshot: {
      ...base.snapshot,
      media: [complexSelected, lotSelected],
      artifacts: [...base.snapshot.artifacts, { ...base.snapshot.artifacts[0]!, id: "artifact-lot-selected", storageRef: "artifact:lot-selected" }],
    },
  } as unknown as PropertyPassportVersion;
  const selected = ownerSelectedLeadMagnetsFromPassportVersion(version, "lot-1", at);
  assert.equal(selected.length, 1);
  assert.equal(selected[0]?.operationalEvidence?.passportMediaId, "media-lot-selected");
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

  const assets = ownerSelectedLeadMagnetsFromPassportVersion(version, "lot-1", at);
  assert.equal(assets.length, 1);
  assert.equal(assets[0]?.operationalEvidence?.passportMediaId, "media-owner-selected");
  assert.equal(assets[0]?.title, "Выбранная владельцем презентация");
  assert.equal(assets[0]?.deliverableSummary, "Подробная презентация с выбранными владельцем условиями покупки");
});

test("owner-selected offer reaches copy generation when its file is not attached yet", () => {
  const selected = ownerSelectedLeadMagnetsFromPassportVersion(passport("DRAFT", {
    artifactId: undefined,
    leadMagnet: { deliverableSummary: "Презентация ЖК с планировками и условиями покупки", primary: true },
  }), "lot-1", at);
  assert.equal(selected.length, 1);
  assert.equal(selected[0]?.title, "Подробная презентация ЖК");
  assert.equal(selected[0]?.deliverableSummary, "Презентация ЖК с планировками и условиями покупки");
  assert.equal(selected[0]?.ready, false);
  assert.equal(selected[0]?.approved, false);
  assert.equal(selected[0]?.deliverable, false);
  assert.equal(selected[0]?.operationalEvidence, undefined);
});
