import assert from "node:assert/strict";
import test from "node:test";
import {
  parseCompetitorPhotoAssessment,
  validateCompetitorPhotoAssessment,
} from "../src/application/competitive-intelligence/competitor-photo-intelligence.js";

const valid = {
  roomType: "KITCHEN",
  scene: "INTERIOR",
  visualQualityScore: 0.9,
  brightnessScore: 0.8,
  clutterScore: 0.2,
  attractivenessScore: 0.75,
  informationScore: 0.85,
  hasTextOverlay: false,
  hasWatermark: false,
  visualFeedback: "Светлая кухня, детали помещения хорошо различимы.",
};

test("parses a structured competitor photo assessment", () => {
  assert.deepEqual(parseCompetitorPhotoAssessment(JSON.stringify(valid)), valid);
});

test("rejects scores outside the normalized range", () => {
  assert.throws(() => validateCompetitorPhotoAssessment({
    ...valid, visualQualityScore: 1.2,
  }), /visualQualityScore/);
});

test("rejects unsupported room labels instead of guessing", () => {
  assert.throws(() => validateCompetitorPhotoAssessment({
    ...valid, roomType: "DINING_ROOM",
  }), /неизвестный тип помещения/);
});

test("rejects incomplete visual assessments", () => {
  assert.throws(() => validateCompetitorPhotoAssessment({
    ...valid, hasWatermark: "unknown",
  }), /визуальные признаки/);
});

test("rejects malformed JSON", () => {
  assert.throws(() => parseCompetitorPhotoAssessment("{broken"));
});
