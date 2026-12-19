import assert from "node:assert/strict";
import test from "node:test";
import { buildNewBuildStudioReview } from "../src/application/content/newbuild-content-studio.js";

const checkedAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
const availabilityFact = { key: "availability", value: "AVAILABLE", verified: true, checkedAt, checkedBy: "manager-1", checkEvidenceReference: "inventory/lot-1/status" };

const media = [{
  id: "upload-1", name: "План квартиры", kind: "UNIT_PLAN", subjectScope: "LOT",
  lotId: "lot-1", source: "DEVELOPER", rights: "CONFIRMED", isVisualization: false,
}];

test("builds a new-build review from the Content Studio form and assessed media", () => {
  const result = buildNewBuildStudioReview({
    city: "Казань", complexName: "Тестовый ЖК", listingScope: "LOT",
    constructionStage: "UNDER_CONSTRUCTION", lotId: "lot-1",
    complexFacts: "Закрытый двор предусмотрен проектом.",
    media,
    assessments: [{
      mediaId: "upload-1", kind: "UNIT_PLAN",
      assessment: { qualityScore: 0.9, brightnessScore: 0.8, clutterScore: 0.1, informationScore: 0.9, attractivenessScore: 0.8 },
    }],
  }, [{ key: "areaM2", value: 54, verified: true }, availabilityFact]);
  assert.equal(result.profile.marketType, "NEW_BUILD");
  assert.equal(result.gallery.status, "READY");
  assert.deepEqual(result.gallery.orderedMediaIds, ["upload-1"]);
  assert.equal(result.gallery.coverCandidates[0]?.concept, "UNIT_PLAN");
  assert.equal(result.profile.complexFacts[0]?.scope, "COMPLEX");
});

test("unknown media rights are surfaced and excluded from the gallery", () => {
  const result = buildNewBuildStudioReview({
    city: "Казань", complexName: "Тестовый ЖК", listingScope: "LOT",
    constructionStage: "PLANNED", lotId: "lot-1",
    media: [{ ...media[0], rights: "UNKNOWN" }],
    assessments: [{
      mediaId: "upload-1", kind: "UNIT_PLAN",
      assessment: { qualityScore: 0.8, brightnessScore: 0.8, clutterScore: 0.1, informationScore: 0.8, attractivenessScore: 0.7 },
    }],
  }, [availabilityFact]);
  assert.equal(result.gallery.status, "NEEDS_HUMAN_REVIEW");
  assert.deepEqual(result.gallery.orderedMediaIds, []);
  assert.ok(result.gallery.reviewIssues.includes("media_provenance_unverified"));
});

test("series mode requires a valid list and preserves per-lot verified facts", () => {
  const result = buildNewBuildStudioReview({
    city: "Казань", complexName: "Тестовый ЖК", listingScope: "MULTI_LOT_SERIES",
    constructionStage: "UNDER_CONSTRUCTION",
    seriesLotsJson: JSON.stringify([
      { id: "lot-1", facts: [{ key: "area", value: 54, verified: true }] },
      { id: "lot-2", facts: [{ key: "area", value: 61, verified: false }] },
    ]),
  }, []);
  assert.equal(result.profile.lots.length, 2);
  assert.deepEqual(result.gallery.seriesMatrix.map((lot) => lot.verifiedFactKeys), [["area"], []]);
});

test("resale and rental are not accepted as new-build profile scopes", () => {
  assert.throws(() => buildNewBuildStudioReview({
    city: "Казань", complexName: "Тестовый ЖК", listingScope: "RESALE",
    constructionStage: "UNKNOWN",
  }, []), /область объявления/);
});

test("watermarks and promotional text are surfaced for human review", () => {
  const result = buildNewBuildStudioReview({
    city: "Казань", complexName: "Тестовый ЖК", listingScope: "LOT",
    constructionStage: "UNDER_CONSTRUCTION", lotId: "lot-1",
    media,
    assessments: [{
      mediaId: "upload-1", kind: "UNIT_PLAN",
      assessment: { qualityScore: 0.8, brightnessScore: 0.8, clutterScore: 0.1, informationScore: 0.8, attractivenessScore: 0.7, hasWatermark: true, hasTextOverlay: true },
    }],
  }, [availabilityFact]);
  assert.equal(result.gallery.status, "NEEDS_HUMAN_REVIEW");
  assert.ok(result.gallery.reviewIssues.some((issue) => issue.startsWith("media_watermark_requires_review:")));
  assert.ok(result.gallery.reviewIssues.some((issue) => issue.startsWith("media_text_overlay_requires_review:")));
});

test("vision scene mismatch with declared media kind requires human review", () => {
  const result = buildNewBuildStudioReview({
    city: "Казань", complexName: "Тестовый ЖК", listingScope: "LOT",
    constructionStage: "UNDER_CONSTRUCTION", lotId: "lot-1",
    media,
    assessments: [{
      mediaId: "upload-1", kind: "UNIT_PLAN",
      assessment: { qualityScore: 0.8, brightnessScore: 0.8, clutterScore: 0.1, informationScore: 0.8, attractivenessScore: 0.7, scene: "INTERIOR" },
    }],
  }, [availabilityFact]);
  assert.equal(result.gallery.status, "NEEDS_HUMAN_REVIEW");
  assert.ok(result.gallery.reviewIssues.includes("media_kind_scene_mismatch:upload-1"));
  assert.ok(result.assessments[0]?.issues.includes("media_kind_scene_mismatch"));
});

test("new-build studio surfaces extracted image text and unmatched numeric overlays", () => {
  const result = buildNewBuildStudioReview({
    city: "Казань", complexName: "Тестовый ЖК", listingScope: "LOT",
    constructionStage: "UNDER_CONSTRUCTION", lotId: "lot-1",
    media,
    assessments: [{
      mediaId: "upload-1", kind: "UNIT_PLAN",
      assessment: {
        qualityScore: 0.8, brightnessScore: 0.8, clutterScore: 0.1,
        informationScore: 0.8, attractivenessScore: 0.7,
        visibleText: ["68,4 м²"],
      },
    }],
  }, [{ key: "areaM2", value: 54, verified: true }]);
  assert.equal(result.mediaTextReview[0]?.status, "UNMATCHED_NUMERIC_TEXT");
  assert.deepEqual(result.mediaTextReview[0]?.visibleText, ["68,4 м²"]);
  assert.deepEqual(result.mediaTextReview[0]?.unmatchedNumericTokens, ["68.4"]);
});

test("exact duplicate uploads are linked and excluded from the gallery", () => {
  const duplicateMedia = [
    media[0]!,
    { ...media[0]!, id: "upload-2", name: "Повтор плана" },
  ];
  const result = buildNewBuildStudioReview({
    city: "Казань", complexName: "Тестовый ЖК", listingScope: "LOT",
    constructionStage: "UNDER_CONSTRUCTION", lotId: "lot-1",
    media: duplicateMedia,
    assessments: [
      {
        mediaId: "upload-1", kind: "UNIT_PLAN",
        assessment: { qualityScore: 0.9, brightnessScore: 0.8, clutterScore: 0.1, informationScore: 0.9, attractivenessScore: 0.8 },
      },
      {
        mediaId: "upload-2", kind: "UNIT_PLAN", duplicateOf: "upload-1",
        assessment: { qualityScore: 0.9, brightnessScore: 0.8, clutterScore: 0.1, informationScore: 0.9, attractivenessScore: 0.8 },
      },
    ],
  }, []);
  assert.equal(result.assessments[1]?.duplicateOf, "upload-1");
  assert.deepEqual(result.gallery.orderedMediaIds, ["upload-1"]);
});


test("successful extraction with no readable text is distinct from missing analysis", () => {
  const base = {
    city: "Казань", complexName: "Тестовый ЖК", listingScope: "LOT",
    constructionStage: "UNDER_CONSTRUCTION", lotId: "lot-1",
    media,
  };
  const analyzedEmpty = buildNewBuildStudioReview({
    ...base,
    assessments: [{
      mediaId: "upload-1", kind: "UNIT_PLAN",
      assessment: {
        qualityScore: 0.8, brightnessScore: 0.8, clutterScore: 0.1,
        informationScore: 0.8, attractivenessScore: 0.7, visibleText: [],
      },
    }],
  }, []);
  assert.equal(analyzedEmpty.mediaTextReview[0]?.status, "NO_TEXT_DETECTED");
  assert.deepEqual(analyzedEmpty.mediaTextReview[0]?.visibleText, []);

  const notAnalyzed = buildNewBuildStudioReview(base, []);
  assert.equal(notAnalyzed.mediaTextReview.length, 0);
  const assessmentMissingText = buildNewBuildStudioReview({
    ...base,
    assessments: [{
      mediaId: "upload-1", kind: "UNIT_PLAN",
      assessment: {
        qualityScore: 0.8, brightnessScore: 0.8, clutterScore: 0.1,
        informationScore: 0.8, attractivenessScore: 0.7,
      },
    }],
  }, []);
  assert.equal(assessmentMissingText.mediaTextReview[0]?.status, "NOT_ANALYZED");
});
