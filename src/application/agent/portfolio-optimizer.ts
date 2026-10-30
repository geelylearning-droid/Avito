import type { ContentVersion, LeadEvent, Listing, PlatformMetricWindow, Property } from "../../domain/model.js";
import type { VerifiedPropertyFact, } from "../content/content-engine.js";
import type { CopywriterModel } from "../content/ai-copywriter.js";
import type { ListingMediaCandidate } from "../content/cover-intelligence.js";
import { optimizeListing, type ListingOptimizationCycleResult } from "./listing-optimization-cycle.js";
import { toOperatorActionCard, type OperatorActionCard } from "./operator-action-card.js";
import type { ExperimentLearningProvider } from "./experiment-learning-provider.js";
import type { EconomicPriority } from "../decisions/economic-priority.js";
import type { EconomicSnapshot } from "../analytics/economic-snapshot.js";

export interface PortfolioListingInput {
  listing: Listing;
  currentContent: ContentVersion;
  facts: readonly VerifiedPropertyFact[];
  media?: readonly ListingMediaCandidate[];
}

export interface PortfolioOptimizationItem {
  listingId: string;
  propertyId: string;
  priorityScore: number;
  result: ListingOptimizationCycleResult;
  card: OperatorActionCard;
}

export interface PortfolioOptimizationFailure {
  listingId: string;
  propertyId: string;
  reason: string;
}

export interface PortfolioOptimizationResult {
  analyzed: number;
  failed: number;
  failures: PortfolioOptimizationFailure[];
  actionable: number;
  queue: PortfolioOptimizationItem[];
  observing: PortfolioOptimizationItem[];
}

function safeFailureReason(error: unknown): string {
  const message = error instanceof Error ? error.message : "Unknown error";
  return message
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]")
    .replace(/\b(?:sk|rk|pk)-[A-Za-z0-9_-]{12,}\b/g, "[REDACTED]")
    .replace(/(password|token|api[_-]?key)\s*[:=]\s*[^,\s]+/gi, "$1=[REDACTED]")
    .replace(/[\r\n]+/g, " ")
    .slice(0, 300)
    .trim() || "Unknown error";
}

function priority(result: ListingOptimizationCycleResult, economic?: EconomicPriority): number {
  if (!result.decision) return 0;
  const gap = Math.abs(result.analysis.weakest?.relativeGap ?? 0);
  const experimentBonus = result.experiment || result.coverExperiment ? 1.15 : 1;
  const value = economic?.evidenceComplete ? economic.expectedValueKopecks ?? 0 : 0;
  const valueWeight = value > 0 ? Math.log10(value + 10) : 1;
  const evidenceWeight = economic?.evidenceComplete === true && economic.causalEvidence === true ? 1 : 0;
  return result.decision.confidence * (1 + Math.min(gap, 2)) * experimentBonus * valueWeight * evidenceWeight;
}

export async function optimizePortfolio(input: {
  items: readonly PortfolioListingInput[];
  properties: readonly Property[];
  windows: readonly PlatformMetricWindow[];
  leads: readonly LeadEvent[];
  copywriter: CopywriterModel;
  createdAt: string;
  baselineFrom: string;
  baselineTo: string;
  testFrom: string;
  testTo: string;
  limit?: number;
  analysisLimit?: number;
  blockedExperimentListingIds?: ReadonlySet<string>;
  learningProvider?: ExperimentLearningProvider;
  economics?: readonly EconomicPriority[];
  economicSnapshot?: EconomicSnapshot;
}): Promise<PortfolioOptimizationResult> {
  const economicsByDecisionId = new Map((input.economics ?? []).map((item) => [item.decisionId,item]));
  const listings = input.items.map((item) => item.listing);
  const itemsToAnalyze = input.analysisLimit === undefined
    ? input.items
    : input.items.slice(0, input.analysisLimit);
  const settled = await Promise.allSettled(itemsToAnalyze.map(async (item) => {
    const result = await optimizeListing({
      target: item.listing, listings, properties: input.properties,
      windows: input.windows, leads: input.leads,
      currentContent: item.currentContent, facts: item.facts, ...(item.media ? { media:item.media } : {}),
      copywriter: input.copywriter, createdAt: input.createdAt,
      baselineFrom: input.baselineFrom, baselineTo: input.baselineTo,
      testFrom: input.testFrom, testTo: input.testTo,
      blockedByActiveExperiment: input.blockedExperimentListingIds?.has(item.listing.id) ?? false,
      ...(input.learningProvider ? { learningProvider: input.learningProvider } : {}),
    });
    const canonicalEconomics = input.economicSnapshot?.listings.get(item.listing.id)?.unitEconomics;
    return {
      listingId: item.listing.id, propertyId: item.listing.propertyId,
      priorityScore: priority(result,result.decision ? economicsByDecisionId.get(result.decision.id) : undefined) * (canonicalEconomics?.status === "FULL_ROMI" ? 1 : 0), result, card: toOperatorActionCard(result),
    };
  }));
  const results = settled.flatMap((entry) => entry.status === "fulfilled" ? [entry.value] : []);
  const failures = settled.flatMap((entry, index) => entry.status === "rejected"
    ? [{
      listingId: itemsToAnalyze[index]!.listing.id,
      propertyId: itemsToAnalyze[index]!.listing.propertyId,
      reason: safeFailureReason(entry.reason),
    }]
    : []);

  const actionable = results.filter((item) => item.result.decision)
    .sort((a,b) => b.priorityScore - a.priorityScore);
  const limit = Math.max(1, input.limit ?? 10);
  return {
    analyzed: results.length,
    failed: failures.length,
    failures,
    actionable: actionable.length,
    queue: actionable.slice(0, limit),
    observing: results.filter((item) => !item.result.decision),
  };
}
