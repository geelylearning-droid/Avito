import assert from "node:assert/strict";
import test from "node:test";
import { OpenAICompetitorPhotoAnalyzer } from "../src/integrations/openai/openai-competitor-photo-analyzer.js";

test("sends an inline competitor image to vision and validates the structured result", async () => {
  let request: Record<string, unknown> | undefined;
  const analyzer = new OpenAICompetitorPhotoAnalyzer({
    responses: {
      async create(input) {
        request = input;
        return { output_text: JSON.stringify({
          roomType: "BEDROOM", scene: "INTERIOR",
          visualQualityScore: 0.8, brightnessScore: 0.75, clutterScore: 0.15,
          attractivenessScore: 0.7, informationScore: 0.8,
          hasTextOverlay: false, hasWatermark: false,
          visualFeedback: "Спальня с читаемой компоновкой мебели.",
        }) };
      },
    },
  }, "test-vision-model");

  const result = await analyzer.analyze({
    photoId: "photo-1",
    dataUrl: "data:image/jpeg;base64,/9j/2Q==",
  });
  assert.equal(result.roomType, "BEDROOM");
  assert.equal(result.scene, "INTERIOR");
  const input = request?.input as Array<{ content: Array<Record<string, unknown>> }>;
  assert.equal(input[0]?.content[1]?.type, "input_image");
  assert.equal(input[0]?.content[1]?.image_url, "data:image/jpeg;base64,/9j/2Q==");
});

test("rejects non-image data URLs before calling the vision API", async () => {
  let called = false;
  const analyzer = new OpenAICompetitorPhotoAnalyzer({
    responses: { async create() { called = true; return { output_text: "{}" }; } },
  }, "test-vision-model");

  await assert.rejects(() => analyzer.analyze({
    photoId: "photo-2", dataUrl: "data:text/plain;base64,SGVsbG8=",
  }), /корректное изображение/);
  assert.equal(called, false);
});
