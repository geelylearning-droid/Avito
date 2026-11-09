import type {
  CompetitorPhotoAnalyzer,
  CompetitorPhotoAssessment,
} from "../../application/competitive-intelligence/competitor-photo-intelligence.js";
import { parseCompetitorPhotoAssessment } from "../../application/competitive-intelligence/competitor-photo-intelligence.js";

interface ResponsesClient {
  responses: { create(input: Record<string, unknown>): Promise<{ output_text?: string }> };
}

const INSTRUCTIONS = `Analyze one photograph from a competitor's real-estate listing.
Return only JSON with:
roomType (one of LIVING_ROOM, KITCHEN, BEDROOM, BATHROOM, FLOORPLAN, EXTERIOR, VIEW, BUILDING, ENTRANCE, BALCONY, PARKING, YARD, INFRASTRUCTURE, OTHER),
scene (INTERIOR, EXTERIOR, FLOORPLAN, OTHER),
visualQualityScore, brightnessScore, clutterScore, attractivenessScore, informationScore (each 0..1),
hasTextOverlay, hasWatermark, visualFeedback.
Classify only what is visibly present. If the image is ambiguous, choose OTHER; never infer a room or property feature that cannot be seen.
visualQualityScore describes technical image quality, not property quality.
brightnessScore: 1 means balanced readable exposure; 0 means too dark or washed out.
clutterScore: 1 means visually cluttered; 0 means visually clean.
attractivenessScore is a subjective visual impression only, NOT a prediction of clicks, leads, or conversion.
informationScore describes how clearly the image communicates visible spatial details.
hasTextOverlay means added promotional text; hasWatermark means visible branding/watermark.
visualFeedback must state the visible scene and one concrete visual strength or weakness. Do not claim that any photo is effective at generating inquiries.`;

export class OpenAICompetitorPhotoAnalyzer implements CompetitorPhotoAnalyzer {
  constructor(
    private readonly client: ResponsesClient,
    private readonly model: string,
    private readonly timeoutMs = 30000,
  ) {}

  async analyze(input: { photoId: string; dataUrl: string }): Promise<CompetitorPhotoAssessment> {
    const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(input.dataUrl);
    if (!match || input.dataUrl.length > 5_600_000) {
      throw new Error("Для AI-анализа требуется корректное изображение JPEG, PNG или WEBP");
    }
    const response = await this.client.responses.create({
      model: this.model,
      instructions: INSTRUCTIONS,
      input: [{ role: "user", content: [
        { type: "input_text", text: "Analyze competitor photo " + input.photoId + ". " + INSTRUCTIONS },
        { type: "input_image", image_url: input.dataUrl, detail: "high" },
      ] }],
      text: { format: { type: "json_object" } },
      max_output_tokens: 400,
    });
    if (!response.output_text) throw new Error("Vision model returned empty output");
    return parseCompetitorPhotoAssessment(response.output_text);
  }
}
