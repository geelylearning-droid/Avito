import assert from "node:assert/strict";
import test from "node:test";
import { OpenAIVisionMediaAnalyzer } from "../src/integrations/openai/openai-vision-media-analyzer.js";

test("vision analyzer preserves clearly legible text snippets for operator review", async () => {
  const analyzer = new OpenAIVisionMediaAnalyzer({
    responses: {
      create: async () => ({
        output_text: JSON.stringify({
          qualityScore: 0.9,
          brightnessScore: 0.8,
          clutterScore: 0.1,
          attractivenessScore: 0.8,
          informationScore: 0.9,
          scene: "FLOORPLAN",
          hasTextOverlay: false,
          hasWatermark: false,
          visibleText: ["58,4 м²", "7 этаж", "Кухня 12,1 м²"],
        }),
      }),
    },
  }, "test-model");
  const result = await analyzer.analyze({
    mediaId: "plan-1",
    sourceUrl: "data:image/jpeg;base64,SGVsbG8=",
  });
  assert.deepEqual(result.visibleText, ["58,4 м²", "7 этаж", "Кухня 12,1 м²"]);
});

test("vision analyzer bounds extracted text snippets", async () => {
  const analyzer = new OpenAIVisionMediaAnalyzer({
    responses: {
      create: async () => ({
        output_text: JSON.stringify({
          qualityScore: 0.9,
          brightnessScore: 0.8,
          clutterScore: 0.1,
          attractivenessScore: 0.8,
          informationScore: 0.9,
          scene: "OTHER",
          hasTextOverlay: false,
          hasWatermark: false,
          visibleText: Array.from({ length: 30 }, (_, index) => "Text " + index),
        }),
      }),
    },
  }, "test-model");
  const result = await analyzer.analyze({
    mediaId: "image-1",
    sourceUrl: "data:image/jpeg;base64,SGVsbG8=",
  });
  assert.equal(result.visibleText?.length, 20);
});
