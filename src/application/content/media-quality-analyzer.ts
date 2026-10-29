export interface MediaQualityAssessment {
  qualityScore: number;
  brightnessScore: number;
  clutterScore: number;
  width?: number;
  height?: number;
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
  };
}
