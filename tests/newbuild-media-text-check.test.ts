import assert from "node:assert/strict";
import test from "node:test";
import { checkNewBuildMediaText } from "../src/application/content/newbuild-media-text-check.js";
import type { NewBuildIntakeProfile } from "../src/application/content/newbuild-intake.js";
import type { PhotoAssessment } from "../src/application/media/photo-intelligence.js";

const base: NewBuildIntakeProfile = {
  marketType: "NEW_BUILD",
  listingScope: "LOT",
  constructionStage: "UNDER_CONSTRUCTION",
  city: "Казань",
  complexName: "Тестовый ЖК",
  lots: [{ id: "lot-1", facts: [
    { key: "areaM2", value: 58.4, scope: "LOT", verified: true },
    { key: "floor", value: 7, scope: "LOT", verified: true },
  ] }],
  complexFacts: [{ key: "handover", value: "IV квартал 2027", scope: "COMPLEX", verified: true }],
  media: [
    { id: "plan-1", name: "План", kind: "UNIT_PLAN", subjectScope: "LOT", lotId: "lot-1", source: "DEVELOPER", rights: "CONFIRMED", isVisualization: false },
  ],
};

test("matches visible numeric plan text against verified facts in the same scope", () => {
  const result = checkNewBuildMediaText(base, [{
    photoId: "plan-1", roles: ["FLOORPLAN"], issues: [], visibleText: ["58,4 м²", "7 этаж"],
  }]);
  assert.equal(result[0]?.status, "NUMERIC_TEXT_MATCHED");
  assert.deepEqual(result[0]?.numericTokens, ["58.4", "7"]);
  assert.deepEqual(result[0]?.matchedFactKeys, ["areaM2", "floor"]);
  assert.deepEqual(result[0]?.unmatchedNumericTokens, []);
});

test("flags numeric image text that has no matching trusted passport value", () => {
  const result = checkNewBuildMediaText(base, [{
    photoId: "plan-1", roles: ["FLOORPLAN"], issues: [], visibleText: ["68,4 м²"],
  }]);
  assert.equal(result[0]?.status, "UNMATCHED_NUMERIC_TEXT");
  assert.deepEqual(result[0]?.unmatchedNumericTokens, ["68.4"]);
});

test("promotional overlay flag takes precedence over numeric matches", () => {
  const result = checkNewBuildMediaText(base, [{
    photoId: "plan-1", roles: ["FLOORPLAN"], issues: ["text_overlay_detected"], visibleText: ["58,4 м²"],
  }]);
  assert.equal(result[0]?.status, "PROMOTIONAL_OVERLAY_REVIEW");
});

test("non-numeric text remains visible for human classification", () => {
  const result = checkNewBuildMediaText(base, [{
    photoId: "plan-1", roles: ["FLOORPLAN"], issues: [], visibleText: ["Удобная планировка"],
  }]);
  assert.equal(result[0]?.status, "TEXT_REQUIRES_REVIEW");
});

test("empty and missing extraction are not conflated", () => {
  const result = checkNewBuildMediaText(base, [
    { photoId: "plan-1", roles: ["FLOORPLAN"], issues: [], visibleText: [] },
    { photoId: "plan-1", roles: ["FLOORPLAN"], issues: [] },
  ]);
  assert.equal(result[0]?.status, "NO_TEXT_DETECTED");
  assert.equal(result[1]?.status, "NOT_ANALYZED");
});

test("numeric text is checked only against the matching lot and complex facts", () => {
  const profile: NewBuildIntakeProfile = {
    ...base,
    listingScope: "MULTI_LOT_SERIES",
    lots: [
      ...base.lots,
      { id: "lot-2", facts: [{ key: "areaM2", value: 61, scope: "LOT", verified: true }] },
    ],
    media: [
      ...base.media,
      { id: "plan-2", name: "План второго лота", kind: "UNIT_PLAN", subjectScope: "LOT", lotId: "lot-2", source: "DEVELOPER", rights: "CONFIRMED", isVisualization: false },
    ],
  };
  const result = checkNewBuildMediaText(profile, [{
    photoId: "plan-2", roles: ["FLOORPLAN"], issues: [], visibleText: ["58,4 м²"],
  }]);
  assert.equal(result[0]?.status, "UNMATCHED_NUMERIC_TEXT");
});

test("unverified fact values cannot ground visible numeric text", () => {
  const profile: NewBuildIntakeProfile = {
    ...base,
    lots: [{ id: "lot-1", facts: [{ key: "areaM2", value: 58.4, scope: "LOT", verified: false }] }],
  };
  const result = checkNewBuildMediaText(profile, [{
    photoId: "plan-1", roles: ["FLOORPLAN"], issues: [], visibleText: ["58,4 м²"],
  }]);
  assert.equal(result[0]?.status, "UNMATCHED_NUMERIC_TEXT");
});

test("building media text is compared only with that building's verified facts", () => {
  const profile: NewBuildIntakeProfile = {
    ...base,
    lots: [{ id: "lot-1", buildingId: "building-1", facts: base.lots[0]!.facts }],
    buildingFacts: [{
      buildingId: "building-1",
      facts: [{ key: "floorsTotal", value: 17, scope: "BUILDING", buildingId: "building-1", verified: true }],
    }],
    media: [{
      id: "building-image",
      name: "Корпус",
      kind: "REAL_FACADE",
      subjectScope: "BUILDING",
      buildingId: "building-1",
      source: "DEVELOPER",
      rights: "CONFIRMED",
      isVisualization: false,
    }],
  };
  const result = checkNewBuildMediaText(profile, [{
    photoId: "building-image", roles: ["EXTERIOR"], issues: [], visibleText: ["17 этажей"],
  }]);
  assert.equal(result[0]?.status, "NUMERIC_TEXT_MATCHED");
  assert.deepEqual(result[0]?.matchedFactKeys, ["floorsTotal"]);
});
