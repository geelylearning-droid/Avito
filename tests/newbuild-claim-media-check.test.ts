import assert from "node:assert/strict";
import test from "node:test";
import { checkNewBuildClaimMedia } from "../src/application/content/newbuild-claim-media-check.js";
import type { NewBuildIntakeProfile } from "../src/application/content/newbuild-intake.js";
import type { PhotoAssessment } from "../src/application/media/photo-intelligence.js";

const base: NewBuildIntakeProfile = {
  marketType: "NEW_BUILD",
  listingScope: "LOT",
  constructionStage: "UNDER_CONSTRUCTION",
  city: "Казань",
  complexName: "Тестовый ЖК",
  lots: [{ id: "lot-1", facts: [
    { key: "areaM2", value: 54, scope: "LOT", verified: true },
    { key: "finish", value: "предчистовая отделка", scope: "LOT", verified: true },
    { key: "floor", value: 7, scope: "LOT", verified: true },
  ] }],
  complexFacts: [
    { key: "complexFact1", value: "Закрытый двор предусмотрен проектом.", scope: "COMPLEX", verified: true },
  ],
  media: [
    { id: "plan-1", name: "План квартиры", kind: "UNIT_PLAN", subjectScope: "LOT", lotId: "lot-1", source: "DEVELOPER", rights: "CONFIRMED", isVisualization: false },
    { id: "interior-1", name: "Интерьер", kind: "REAL_INTERIOR", subjectScope: "LOT", lotId: "lot-1", source: "AGENCY", rights: "CONFIRMED", isVisualization: false },
    { id: "yard-render", name: "Рендер двора", kind: "VISUALIZATION", subjectScope: "COMPLEX", source: "DEVELOPER", rights: "CONFIRMED", isVisualization: true, displayLabel: "Визуализация двора" },
  ],
};

const assessed: PhotoAssessment[] = [
  { photoId: "plan-1", roles: ["FLOORPLAN"], informationScore: 0.9, issues: [] },
  { photoId: "interior-1", roles: ["LIVING_ROOM"], informationScore: 0.8, issues: [] },
  { photoId: "yard-render", roles: ["YARD"], informationScore: 0.8, issues: [] },
];

test("matches a verified lot claim to an assessed same-lot plan without treating it as proof", () => {
  const [check] = checkNewBuildClaimMedia(base, assessed, ["areaM2=54"], "lot-1");
  assert.equal(check?.status, "VISUAL_CANDIDATE");
  assert.deepEqual(check?.candidateMediaIds, ["plan-1"]);
  assert.match(check?.limitation ?? "", /не подтверждает точную площадь/);
  assert.equal(check?.humanReviewRequired, true);
});

test("does not match a lot claim to media from another lot", () => {
  const profile: NewBuildIntakeProfile = {
    ...base,
    listingScope: "MULTI_LOT_SERIES",
    lots: [
      ...base.lots,
      { id: "lot-2", facts: [{ key: "areaM2", value: 61, scope: "LOT", verified: true }] },
    ],
    media: base.media,
  };
  const [check] = checkNewBuildClaimMedia(profile, assessed, ["areaM2=61"], "lot-2");
  assert.equal(check?.status, "SCOPE_MISMATCH");
  assert.deepEqual(check?.candidateMediaIds, []);
});

test("does not treat a project visualization as proof of a real courtyard", () => {
  const [check] = checkNewBuildClaimMedia(base, assessed, ["complexFact1=Закрытый двор предусмотрен проектом."]);
  assert.equal(check?.status, "VISUALIZATION_ONLY");
  assert.deepEqual(check?.candidateMediaIds, ["yard-render"]);
  assert.match(check?.limitation ?? "", /показывают проект/);
});

test("requires document evidence for non-visual claims such as floor", () => {
  const [check] = checkNewBuildClaimMedia(base, assessed, ["floor=7"], "lot-1");
  assert.equal(check?.status, "DOCUMENT_EVIDENCE_REQUIRED");
});

test("surfaces rights review before recommending a media candidate", () => {
  const profile = { ...base, media: base.media.map((item) => item.id === "plan-1" ? { ...item, rights: "PENDING" as const } : item) };
  const [check] = checkNewBuildClaimMedia(profile, assessed, ["areaM2=54"], "lot-1");
  assert.equal(check?.status, "RIGHTS_REVIEW");
});

test("requires photo assessment before returning a visual candidate", () => {
  const [check] = checkNewBuildClaimMedia(base, [], ["areaM2=54"], "lot-1");
  assert.equal(check?.status, "MEDIA_NOT_ASSESSED");
});

test("assessment warnings require human review", () => {
  const flagged = assessed.map((item) => item.photoId === "plan-1" ? { ...item, issues: ["text_overlay_detected"] } : item);
  const [check] = checkNewBuildClaimMedia(base, flagged, ["areaM2=54"], "lot-1");
  assert.equal(check?.status, "HUMAN_REVIEW");
});

test("unknown and unverified claims cannot be mapped to media", () => {
  const [missing] = checkNewBuildClaimMedia(base, assessed, ["unknown=claim"], "lot-1");
  assert.equal(missing?.status, "FACT_NOT_IN_PROFILE");
  const profile = { ...base, lots: [{ id: "lot-1", facts: [{ key: "areaM2", value: 54, scope: "LOT" as const, verified: false }] }] };
  const [unverified] = checkNewBuildClaimMedia(profile, assessed, ["areaM2=54"], "lot-1");
  assert.equal(unverified?.status, "UNVERIFIED_FACT");
});

test("does not leak a different lot's facts into the selected lot review", () => {
  const profile: NewBuildIntakeProfile = {
    ...base,
    listingScope: "MULTI_LOT_SERIES",
    lots: [
      ...base.lots,
      { id: "lot-2", facts: [{ key: "areaM2", value: 61, scope: "LOT", verified: true }] },
    ],
  };
  const [check] = checkNewBuildClaimMedia(profile, assessed, ["areaM2=61"], "lot-1");
  assert.equal(check?.status, "FACT_NOT_IN_PROFILE");
});

test("resolves generated feature claims that preserve the source fact key prefix", () => {
  const [check] = checkNewBuildClaimMedia(base, assessed, [
    "feature1=complexFact1: Закрытый двор предусмотрен проектом.",
  ]);
  assert.equal(check?.status, "VISUALIZATION_ONLY");
  assert.deepEqual(check?.candidateMediaIds, ["yard-render"]);
});

test("building-level claim is visible only through the selected lot's building", () => {
  const profile: NewBuildIntakeProfile = {
    ...base,
    lots: [{ id: "lot-1", buildingId: "building-1", facts: base.lots[0]!.facts }],
    buildingFacts: [{
      buildingId: "building-1",
      facts: [{ key: "handover", value: "IV квартал 2027", scope: "BUILDING", buildingId: "building-1", verified: true }],
    }],
  };
  const [check] = checkNewBuildClaimMedia(profile, assessed, ["handover=IV квартал 2027"], "lot-1");
  assert.equal(check?.status, "DOCUMENT_EVIDENCE_REQUIRED");
  assert.equal(check?.factScope, "BUILDING");

  const otherBuilding: NewBuildIntakeProfile = {
    ...profile,
    lots: [{ id: "lot-1", buildingId: "building-2", facts: base.lots[0]!.facts }],
  };
  const [missing] = checkNewBuildClaimMedia(otherBuilding, assessed, ["handover=IV квартал 2027"], "lot-1");
  assert.equal(missing?.status, "FACT_NOT_IN_PROFILE");
});
