export interface MediaQualityAssessment {
  qualityScore: number;
  brightnessScore: number;
  clutterScore: number;
  width?: number;
  height?: number;
  scene?: "INTERIOR" | "EXTERIOR" | "FLOORPLAN" | "OTHER";
  hasTextOverlay?: boolean;
  hasWatermark?: boolean;
  attractivenessScore?: number;
  informationScore?: number;
  visualFeedback?: string;
  /** Model-extracted legible text snippets; advisory and not a substitute for OCR/manual review. */
  visibleText?: string[];
}

export interface MediaQualityAnalyzer {
  analyze(input: { mediaId: string; sourceUrl: string }): Promise<MediaQualityAssessment>;
}

export function normalizeMediaScore(value: number): number {
  if (!Number.isFinite(value)) throw new Error("Media score must be finite");
  return Math.max(0, Math.min(1, value));
}

export function normalizeAssessment(value: MediaQualityAssessment): MediaQualityAssessment {
  return {
    qualityScore:normalizeMediaScore(value.qualityScore),
    brightnessScore:normalizeMediaScore(value.brightnessScore),
    clutterScore:normalizeMediaScore(value.clutterScore),
    ...(value.width && value.width > 0 ? { width:Math.round(value.width) } : {}),
    ...(value.height && value.height > 0 ? { height:Math.round(value.height) } : {}),
    ...(value.scene ? { scene:value.scene } : {}), ...(value.hasTextOverlay == null ? {} : { hasTextOverlay:value.hasTextOverlay }),
    ...(value.hasWatermark == null ? {} : { hasWatermark:value.hasWatermark }),
    ...(value.attractivenessScore == null ? {} : { attractivenessScore:normalizeMediaScore(value.attractivenessScore) }),
    ...(value.informationScore == null ? {} : { informationScore:normalizeMediaScore(value.informationScore) }),
    ...(typeof value.visualFeedback === "string" ? { visualFeedback:value.visualFeedback.slice(0,1000) } : {}),
    ...(Array.isArray(value.visibleText) ? { visibleText:[...new Set(value.visibleText.filter((item): item is string => typeof item === "string").map((item) => item.trim().slice(0,160)).filter(Boolean))].slice(0,20) } : {}),
  };
}
