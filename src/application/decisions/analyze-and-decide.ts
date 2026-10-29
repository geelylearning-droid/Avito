import type { Decision, LeadEvent, Listing, PlatformMetricWindow, Property } from "../../domain/model.js";
import { analyzeListing, type ListingAnalysis } from "../analytics/analysis-engine.js";
import { decisionFromBottleneck } from "./decision-engine.js";
import { diagnoseAvitoStrategy, type AvitoStrategyDiagnosis } from "./avito-strategy.js";

export interface AnalyzeAndDecideResult {
  analysis: ListingAnalysis;
  decision?: Decision;
  strategy: AvitoStrategyDiagnosis;
}

export function analyzeAndDecide(input: {
  target: Listing;
  listings: readonly Listing[];
  properties: readonly Property[];
  windows: readonly PlatformMetricWindow[];
  leads: readonly LeadEvent[];
  createdAt: string;
  policyVersion?: string;
}): AnalyzeAndDecideResult {
  const analysis = analyzeListing(input);
  const property = input.properties.find((p) => p.id === input.target.propertyId);
  if (!property) throw new Error("Target property not found");
  const strategy = diagnoseAvitoStrategy({ analysis, property });
  if (!analysis.weakest) return { analysis, strategy };

  const decision = decisionFromBottleneck({
    listingId: input.target.id,
    signal: analysis.weakest,
    createdAt: input.createdAt,
    policyVersion: input.policyVersion ?? "decision-v1",
  });

  return decision ? { analysis, decision, strategy } : { analysis, strategy };
}
