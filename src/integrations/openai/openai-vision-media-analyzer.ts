import type { MediaQualityAnalyzer, MediaQualityAssessment } from "../../application/content/media-quality-analyzer.js";
import { normalizeAssessment } from "../../application/content/media-quality-analyzer.js";

interface ResponsesClient {
  responses: { create(input: Record<string, unknown>): Promise<{ output_text?: string }> };
}

const INSTRUCTIONS = `Analyze this real-estate listing photo for use as the first image in an Avito apartment listing.
Return only a JSON object with:
qualityScore, brightnessScore, clutterScore, attractivenessScore, informationScore (each 0..1),
scene (INTERIOR, EXTERIOR, FLOORPLAN, OTHER),
hasTextOverlay, hasWatermark, width, height, visualFeedback, visibleText.
visibleText must be an array of up to 20 short, exact snippets that are clearly legible in the image. Include visible numbers, areas, prices, floors, dates and promotional phrases; preserve the text as seen. Do not reconstruct cropped or blurry text, infer missing words, or treat a guessed reading as certain. Return an empty array when no text is clearly legible. Include native plan labels as well as added overlays; the operator will distinguish them.
Scores: quality = sharpness/composition/technical quality; brightness = 1 for balanced readable exposure, 0 for too dark/washed out;
clutter = 1 for visually cluttered, 0 for clean; attractiveness = appeal to a home buyer without inventing property quality;
information = how clearly the image communicates the property.
Do not infer facts about the property. Text overlay means added promotional text; watermark means visible branding/watermark.
If uncertain, use middle scores and OTHER. visualFeedback should briefly explain the biggest weakness and a concrete improvement to the shot (or say that the photo is already suitable). Do not claim a missing room or feature exists. Width and height should be pixels when inferable, otherwise omit them.`;

function parseAssessment(raw: string): MediaQualityAssessment {
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  const numeric = (key: string): number => {
    const value = parsed[key];
    if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("Invalid vision response field: " + key);
    return value;
  };
  const scene = parsed.scene;
  if (scene !== "INTERIOR" && scene !== "EXTERIOR" && scene !== "FLOORPLAN" && scene !== "OTHER") {
    throw new Error("Invalid vision response scene");
  }
  if (typeof parsed.hasTextOverlay !== "boolean" || typeof parsed.hasWatermark !== "boolean") {
    throw new Error("Invalid vision response flags");
  }
  return normalizeAssessment({
    qualityScore:numeric("qualityScore"), brightnessScore:numeric("brightnessScore"),
    clutterScore:numeric("clutterScore"), attractivenessScore:numeric("attractivenessScore"),
    informationScore:numeric("informationScore"), scene, hasTextOverlay:parsed.hasTextOverlay,
    hasWatermark:parsed.hasWatermark,
    ...(typeof parsed.visualFeedback === "string" ? { visualFeedback:parsed.visualFeedback } : {}),
    ...(Array.isArray(parsed.visibleText) ? { visibleText:parsed.visibleText.filter((item): item is string => typeof item === "string").slice(0,20) } : {}),
    ...(typeof parsed.width === "number" ? { width:parsed.width } : {}),
    ...(typeof parsed.height === "number" ? { height:parsed.height } : {}),
  });
}

export class OpenAIVisionMediaAnalyzer implements MediaQualityAnalyzer {
  constructor(
    private readonly client: ResponsesClient,
    private readonly model: string,
    private readonly timeoutMs = 20000,
  ) {}

  async analyze(input: { mediaId: string; sourceUrl: string }): Promise<MediaQualityAssessment> {
    const inlinePrefixes = ["data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,", "data:image/gif;base64,"];
    const comma = input.sourceUrl.indexOf(",");
    const isInlineImage = inlinePrefixes.some((prefix) => input.sourceUrl.startsWith(prefix)) && comma > 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(input.sourceUrl.slice(comma + 1)) && input.sourceUrl.length <= 5_600_000;
    if (!isInlineImage) {
      const url = new URL(input.sourceUrl);
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Unsupported media URL protocol");
    }
    const response = await this.client.responses.create({
      model:this.model,
      instructions:INSTRUCTIONS,
      input:[{ role:"user", content:[
        { type:"input_text", text:"Assess listing media ID " + input.mediaId + ". " + INSTRUCTIONS },
        { type:"input_image", image_url:input.sourceUrl, detail:"high" },
      ]}],
      text:{ format:{ type:"json_object" } },
      max_output_tokens:500,
    });
    if (!response.output_text) throw new Error("Vision model returned empty output");
    return parseAssessment(response.output_text);
  }
}
