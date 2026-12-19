import assert from "node:assert/strict";
import test from "node:test";
import type { PropertyPassportVersion } from "../src/domain/property-passport.js";
import type { ReadyLeadMagnet } from "../src/application/content/description-intelligence.js";
import { resolveLeadMagnetRequest } from "../src/application/content/lead-magnet-request-routing.js";

const asOf = "2026-12-19T12:00:00.000Z";

function approvedVersion(): PropertyPassportVersion {
  return {
    id: "passport-version-1",
    passportId: "passport-1",
    version: 3,
    status: "APPROVED",
    snapshot: {
      passportId: "passport-1",
      complex: { id: "complex-1" },
      buildings: [],
      lots: [],
      sources: [{ id: "source-1" }],
      media: [{
        id: "media-1",
        artifactId: "artifact-1",
        rightsStatus: "CONFIRMED",
        sourceId: "source-1",
        subjectScope: "COMPLEX",
        subjectId: "complex-1",
      }],
      artifacts: [{
        id: "artifact-1",
        sourceId: "source-1",
        sha256: "a".repeat(64),
      }],
    },
  } as unknown as PropertyPassportVersion;
}

function readyAsset(kind: ReadyLeadMagnet["kind"] = "PAYMENT_CALCULATION"): ReadyLeadMagnet {
  return {
    kind,
    title: "Расчёт платежа",
    ready: true,
    approved: true,
    deliverable: true,
    deliverySla: "10 минут",
    deliverableSummary: "Расчёт по подтверждённым параметрам объекта",
    operationalEvidence: {
      passportMediaId: "media-1",
      passportArtifactId: "artifact-1",
      passportVersionId: "passport-version-1",
      passportVersion: 3,
      assetLocator: "artifact:artifact-1",
      sha256: "a".repeat(64),
      ownerId: "operator-1",
      rightsStatus: "CONFIRMED",
      approvalStatus: "APPROVED",
      validUntil: "2026-12-20T12:00:00.000Z",
      deliveryChannels: ["AVITO_CHAT"],
      sla: {
        duration: "10 минут",
        confirmedBy: "operator-1",
        confirmedAt: "2026-12-19T11:00:00.000Z",
        processRef: "SOP-LEAD-MAGNET-01",
      },
    },
  };
}

test("routes explicit Russian code words and normalizes Ё/Е", () => {
  const result = resolveLeadMagnetRequest({
    message: "Добрый день! Пришлите, пожалуйста, расчёт.",
    candidates: [],
    asOf,
  });
  assert.equal(result.status, "NO_MATCHING_ASSET");
  if (result.status === "NO_MATCHING_ASSET") assert.equal(result.expectedKind, "PAYMENT_CALCULATION");

  const comparison = resolveLeadMagnetRequest({
    message: "СРАВНЕНИЕ",
    candidates: [],
    asOf,
  });
  assert.equal(comparison.status, "NO_MATCHING_ASSET");
  if (comparison.status === "NO_MATCHING_ASSET") assert.equal(comparison.expectedKind, "COMPARISON");
});

test("does not match code words embedded inside another word", () => {
  const result = resolveLeadMagnetRequest({
    message: "Мне нужен планировщик для квартиры.",
    candidates: [],
    asOf,
  });
  assert.equal(result.status, "NO_MATCHING_ASSET");
});

test("requires exactly one explicit code word", () => {
  assert.equal(resolveLeadMagnetRequest({ message: "Здравствуйте", candidates: [], asOf }).status, "NO_CODE_WORD");
  assert.equal(resolveLeadMagnetRequest({ message: "ПЛАН и РАСЧЁТ", candidates: [], asOf }).status, "AMBIGUOUS_INTENT");
});

test("blocks synthetic or incomplete assets before operator review", () => {
  const asset = readyAsset();
  const result = resolveLeadMagnetRequest({
    message: "РАСЧЕТ",
    candidates: [{ asset: { ...asset, operationalEvidence: { ...asset.operationalEvidence!, syntheticOnly: true } }, passportVersion: approvedVersion() }],
    asOf,
  });
  assert.equal(result.status, "ASSET_BLOCKED");
  if (result.status === "ASSET_BLOCKED") assert.equal(result.reason, "NOT_OPERATIONALLY_READY");
});

test("only prepares an operator review for a unique asset bound to the exact approved passport version", () => {
  const result = resolveLeadMagnetRequest({
    message: "Можно РАСЧЕТ, пожалуйста?",
    candidates: [{ asset: readyAsset(), passportVersion: approvedVersion() }],
    asOf,
  });
  assert.equal(result.status, "READY_FOR_OPERATOR_REVIEW");
  if (result.status === "READY_FOR_OPERATOR_REVIEW") {
    assert.equal(result.passportVersionId, "passport-version-1");
    assert.equal(result.passportVersion, 3);
    assert.equal(result.asset.title, "Расчёт платежа");
  }
});

test("does not choose between multiple eligible assets", () => {
  const result = resolveLeadMagnetRequest({
    message: "ПЛАН",
    candidates: [
      { asset: readyAsset("FLOOR_PLAN"), passportVersion: approvedVersion() },
      { asset: readyAsset("FLOOR_PLAN"), passportVersion: approvedVersion() },
    ],
    asOf,
  });
  assert.equal(result.status, "AMBIGUOUS_ASSET");
});
