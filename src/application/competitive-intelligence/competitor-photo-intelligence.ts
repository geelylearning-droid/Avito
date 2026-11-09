export const COMPETITOR_ROOM_TYPES = [
  "LIVING_ROOM", "KITCHEN", "BEDROOM", "BATHROOM", "FLOORPLAN",
  "EXTERIOR", "VIEW", "BUILDING", "ENTRANCE", "BALCONY",
  "PARKING", "YARD", "INFRASTRUCTURE", "OTHER",
] as const;

export type CompetitorRoomType = typeof COMPETITOR_ROOM_TYPES[number];
export type CompetitorPhotoScene = "INTERIOR" | "EXTERIOR" | "FLOORPLAN" | "OTHER";

export interface CompetitorPhotoAssessment {
  roomType: CompetitorRoomType;
  scene: CompetitorPhotoScene;
  visualQualityScore: number;
  brightnessScore: number;
  clutterScore: number;
  attractivenessScore: number;
  informationScore: number;
  hasTextOverlay: boolean;
  hasWatermark: boolean;
  visualFeedback: string;
}

export interface CompetitorPhotoAnalyzer {
  analyze(input: { photoId: string; dataUrl: string }): Promise<CompetitorPhotoAssessment>;
}

function boundedScore(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error("Некорректная оценка фотографии: " + field);
  }
  return value;
}

export function validateCompetitorPhotoAssessment(
  value: Record<string, unknown>,
): CompetitorPhotoAssessment {
  const roomType = value.roomType;
  const scene = value.scene;
  if (!COMPETITOR_ROOM_TYPES.includes(roomType as CompetitorRoomType)) {
    throw new Error("AI вернул неизвестный тип помещения");
  }
  if (scene !== "INTERIOR" && scene !== "EXTERIOR" && scene !== "FLOORPLAN" && scene !== "OTHER") {
    throw new Error("AI вернул неизвестный тип сцены");
  }
  if (typeof value.hasTextOverlay !== "boolean" || typeof value.hasWatermark !== "boolean") {
    throw new Error("AI вернул некорректные визуальные признаки");
  }
  if (typeof value.visualFeedback !== "string" || value.visualFeedback.trim().length === 0) {
    throw new Error("AI не вернул пояснение к фотографии");
  }
  return {
    roomType: roomType as CompetitorRoomType,
    scene,
    visualQualityScore: boundedScore(value.visualQualityScore, "visualQualityScore"),
    brightnessScore: boundedScore(value.brightnessScore, "brightnessScore"),
    clutterScore: boundedScore(value.clutterScore, "clutterScore"),
    attractivenessScore: boundedScore(value.attractivenessScore, "attractivenessScore"),
    informationScore: boundedScore(value.informationScore, "informationScore"),
    hasTextOverlay: value.hasTextOverlay,
    hasWatermark: value.hasWatermark,
    visualFeedback: value.visualFeedback.trim().slice(0, 1200),
  };
}

export function parseCompetitorPhotoAssessment(raw: string): CompetitorPhotoAssessment {
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("AI вернул ответ не в формате объекта");
  }
  return validateCompetitorPhotoAssessment(parsed as Record<string, unknown>);
}
