import type { Decision, LeadEvent, Listing, PlatformMetricWindow, Property } from "../../domain/model.js";
import { rankDecisions, type RankedDecision } from "./rank-decisions.js";
import type { EconomicPriority } from "./economic-priority.js";
import { analyzeAndDecide, type AnalyzeAndDecideResult } from "./analyze-and-decide.js";

export interface PortfolioDecisionResult {
  listingsAnalyzed: number;
  decisions: Decision[];
  ranked: RankedDecision[];
  results: AnalyzeAndDecideResult[];
}

export function buildPortfolioDecisions(input: {
  listings: readonly Listing[];
  properties: readonly Property[];
  windows: readonly PlatformMetricWindow[];
  leads: readonly LeadEvent[];
  createdAt: string;
  policyVersion?: string;
  economics?: readonly EconomicPriority[];
}): PortfolioDecisionResult {
  const results = input.listings.map((target) => analyzeAndDecide({
    target,
    listings: input.listings,
    properties: input.properties,
    windows: input.windows,
    leads: input.leads,
    createdAt: input.createdAt,
    policyVersion: input.policyVersion,
  }));

  const decisions = results.flatMap((result) => result.decision ? [result.decision] : []);
  return {
    listingsAnalyzed: results.length,
    decisions,
    ranked: rankDecisions(decisions, input.economics ?? []),
    results,
  };
}
