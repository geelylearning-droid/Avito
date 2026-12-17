import assert from "node:assert/strict";
import test from "node:test";
import { recommendCover, type ListingMediaCandidate } from "../src/application/content/cover-intelligence.js";

function candidate(overrides: Partial<ListingMediaCandidate> = {}): ListingMediaCandidate {
  return {
    id:"photo-a", position:0, kind:"PHOTO", width:1600, height:1200,
    technicalStatus:"PASS", modelConfidence:0.9,
    qualityScore:0.8, brightnessScore:0.8, clutterScore:0.2,
    scene:"INTERIOR", hasTextOverlay:false, hasWatermark:false,
    attractivenessScore:0.8, informationScore:0.8,
    ...overrides,
  };
}

test("missing visual scores never receive neutral defaults or a cover recommendation", () => {
  const result = recommendCover([
    candidate({ id:"current", position:0 }),
    candidate({ id:"alternative", position:1, qualityScore:undefined }),
  ]);
  assert.equal(result.status,"INSUFFICIENT_DATA");
  assert.equal(result.shouldChange,false);
  assert.match(result.reason,/Нет альтернативной фотографии/);
});

test("unknown or review-only technical status is not eligible", () => {
  const result = recommendCover([
    candidate({ id:"current", position:0 }),
    candidate({ id:"alternative", position:1, technicalStatus:"REVIEW", attractivenessScore:1 }),
  ]);
  assert.equal(result.status,"INSUFFICIENT_DATA");
  assert.equal(result.shouldChange,false);
});

test("floorplans and renders are not cover candidates", () => {
  const result = recommendCover([
    candidate({ id:"current", position:0 }),
    candidate({ id:"floorplan", position:1, kind:"FLOORPLAN", scene:"FLOORPLAN", attractivenessScore:1 }),
    candidate({ id:"render", position:2, kind:"RENDER", attractivenessScore:1 }),
  ]);
  assert.equal(result.status,"INSUFFICIENT_DATA");
  assert.equal(result.shouldChange,false);
});

test("a stronger eligible real photo is recommended only as an experiment hypothesis", () => {
  const result = recommendCover([
    candidate({ id:"current", position:0, qualityScore:0.5, brightnessScore:0.5, attractivenessScore:0.5, informationScore:0.5 }),
    candidate({ id:"alternative", position:1, qualityScore:1, brightnessScore:1, clutterScore:0, attractivenessScore:1, informationScore:1, visualFeedback:"Светлый общий план комнаты." }),
  ]);
  assert.equal(result.status,"RECOMMEND");
  assert.equal(result.shouldChange,true);
  assert.equal(result.currentCoverId,"current");
  assert.equal(result.recommendedCoverId,"alternative");
  assert.match(result.reason,/гипотеза для эксперимента/);
});

test("a small score difference does not trigger a recommendation", () => {
  const result = recommendCover([
    candidate({ id:"current", position:0 }),
    candidate({ id:"alternative", position:1, qualityScore:0.82, attractivenessScore:0.82 }),
  ]);
  assert.equal(result.status,"NO_CHANGE");
  assert.equal(result.shouldChange,false);
});

test("duplicate media IDs stop comparison", () => {
  const result = recommendCover([
    candidate({ id:"same", position:0 }),
    candidate({ id:"same", position:1, qualityScore:1, attractivenessScore:1 }),
  ]);
  assert.equal(result.status,"INSUFFICIENT_DATA");
  assert.equal(result.shouldChange,false);
});
