export type EconomicConfidence = "INSUFFICIENT_DATA" | "LOW" | "MEDIUM" | "HIGH";

const CONFIDENCE_WEIGHT: Record<EconomicConfidence, number> = {
  INSUFFICIENT_DATA: 0,
  LOW: 0.25,
  MEDIUM: 0.6,
  HIGH: 1,
};

export function confidenceWeight(confidence: EconomicConfidence): number {
  return CONFIDENCE_WEIGHT[confidence];
}

export function confidenceAdjustedMarginalRomi(
  marginalRomi: number,
  confidence: EconomicConfidence,
): number {
  if (!Number.isFinite(marginalRomi)) throw new Error("marginalRomi must be finite");
  return marginalRomi * confidenceWeight(confidence);
}

export function numericConfidenceBand(confidence: number): EconomicConfidence {
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    throw new Error("confidence must be between zero and one");
  }
  if (confidence >= 0.85) return "HIGH";
  if (confidence >= 0.6) return "MEDIUM";
  if (confidence > 0) return "LOW";
  return "INSUFFICIENT_DATA";
}
