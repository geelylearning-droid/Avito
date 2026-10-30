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
