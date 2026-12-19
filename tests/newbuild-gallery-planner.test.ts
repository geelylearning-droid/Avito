import assert from "node:assert/strict";
import test from "node:test";
import { planNewBuildGallery } from "../src/application/content/newbuild-gallery-planner.js";
import type { NewBuildIntakeProfile } from "../src/application/content/newbuild-intake.js";

const checkedAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();

const base: NewBuildIntakeProfile = {
  marketType: "NEW_BUILD",
  listingScope: "LOT",
  constructionStage: "UNDER_CONSTRUCTION",
  city: "Казань",
  complexName: "Тестовый ЖК",
  lots: [{ id: "lot-1", facts: [
    { key: "area", value: 54, scope: "LOT", verified: true },
    { key: "availability", value: "AVAILABLE", scope: "LOT", verified: true, checkedAt, checkedBy: "manager-1", checkEvidenceReference: "inventory/lot-1/status" },
  ] }],
  complexFacts: [{ key: "courtyard", value: "closed", scope: "COMPLEX", verified: true }],
  media: [
    { id: "plan", name: "План", kind: "UNIT_PLAN", subjectScope: "LOT", lotId: "lot-1", source: "DEVELOPER", rights: "CONFIRMED", isVisualization: false },
    { id: "render", name: "Рендер", kind: "VISUALIZATION", subjectScope: "COMPLEX", source: "DEVELOPER", rights: "CONFIRMED", isVisualization: true, displayLabel: "Визуализация проекта" },
    { id: "yard", name: "Двор", kind: "REAL_COURTYARD", subjectScope: "COMPLEX", source: "AGENCY", rights: "CONFIRMED", isVisualization: false },
    { id: "room", name: "Шоурум", kind: "REAL_INTERIOR", subjectScope: "COMPLEX", source: "AGENCY", rights: "CONFIRMED", isVisualization: false },
  ],
};

test("under-construction gallery prioritizes unit plan and offers only available cover concepts", () => {
  const plan = planNewBuildGallery(base, [
    { photoId: "plan", roles: ["FLOORPLAN"], informationScore: 0.8, coverScore: 0.7, issues: [] },
    { photoId: "render", roles: ["LIVING_ROOM"], informationScore: 0.9, coverScore: 0.95, issues: [] },
    { photoId: "yard", roles: ["YARD"], informationScore: 0.7, coverScore: 0.8, issues: [] },
    { photoId: "room", roles: ["LIVING_ROOM"], informationScore: 0.8, coverScore: 0.6, issues: [] },
  ]);
  assert.equal(plan.orderedMediaIds[0], "plan");
  assert.deepEqual(plan.coverCandidates.map((x) => x.concept), ["UNIT_PLAN", "ROOM_OR_SHOWROOM", "BUILDING_OR_COURTYARD"]);
  assert.equal(plan.status, "READY");
});

test("commissioned building prioritizes real interior and facade over visualization", () => {
  const profile = { ...base, constructionStage: "COMMISSIONED" as const };
  const plan = planNewBuildGallery(profile, [
    { photoId: "plan", roles: ["FLOORPLAN"], informationScore: 0.9, coverScore: 0.8, issues: [] },
    { photoId: "render", roles: ["LIVING_ROOM"], informationScore: 1, coverScore: 1, issues: [] },
    { photoId: "yard", roles: ["YARD"], informationScore: 0.7, coverScore: 0.7, issues: [] },
    { photoId: "room", roles: ["LIVING_ROOM"], informationScore: 0.8, coverScore: 0.9, issues: [] },
  ]);
  assert.equal(plan.orderedMediaIds[0], "room");
  assert.equal(plan.orderedMediaIds[plan.orderedMediaIds.length - 1], "render");
  assert.equal(plan.status, "READY");
});

test("multi-lot series matrix contains per-lot verified facts and media only", () => {
  const profile: NewBuildIntakeProfile = {
    ...base,
    listingScope: "MULTI_LOT_SERIES",
    lots: [
      { id: "lot-1", facts: [{ key: "area", value: 54, scope: "LOT", verified: true }] },
      { id: "lot-2", facts: [{ key: "floor", value: 8, scope: "LOT", verified: false }] },
    ],
    media: [
      base.media[0]!,
      { id: "plan-2", name: "План 2", kind: "UNIT_PLAN", subjectScope: "LOT", lotId: "lot-2", source: "DEVELOPER", rights: "CONFIRMED", isVisualization: false },
    ],
  };
  const plan = planNewBuildGallery(profile, [
    { photoId: "plan", roles: ["FLOORPLAN"], issues: [] },
    { photoId: "plan-2", roles: ["FLOORPLAN"], issues: [] },
  ]);
  assert.deepEqual(plan.seriesMatrix, [
    { lotId: "lot-1", verifiedFactKeys: ["area"], mediaIds: ["plan"] },
    { lotId: "lot-2", verifiedFactKeys: [], mediaIds: ["plan-2"] },
  ]);
});
