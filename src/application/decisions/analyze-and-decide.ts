import type { Decision, LeadEvent, Listing, PlatformMetricWindow, Property } from "../../domain/model.js";
import { analyzeListing, type ListingAnalysis } from "../analytics/analysis-engine.js";
import { decisionFromBottleneck } from "./decision-engine.js";

export interface AnalyzeAndDecideResult {
  analysis: ListingAnalysis;
  decision?: Decision;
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
  if (!analysis.weakest) return { analysis };

  const decision = decisionFromBottleneck({
    listingId: input.target.id,
    signal: analysis.weakest,
    createdAt: input.createdAt,
    policyVersion: input.policyVersion ?? "decision-v1",
  });

  return decision ? { analysis, decision } : { analysis };
}
