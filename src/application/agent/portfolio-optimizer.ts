import type { ContentVersion, LeadEvent, Listing, PlatformMetricWindow, Property } from "../../domain/model.js";
import type { VerifiedPropertyFact, } from "../content/content-engine.js";
import type { CopywriterModel } from "../content/ai-copywriter.js";
import type { ListingMediaCandidate } from "../content/cover-intelligence.js";
import { optimizeListing, type ListingOptimizationCycleResult } from "./listing-optimization-cycle.js";
import { toOperatorActionCard, type OperatorActionCard } from "./operator-action-card.js";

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

export interface PortfolioOptimizationResult {
  analyzed: number;
  actionable: number;
  queue: PortfolioOptimizationItem[];
  observing: PortfolioOptimizationItem[];
}

function priority(result: ListingOptimizationCycleResult): number {
  if (!result.decision) return 0;
  const gap = Math.abs(result.analysis.weakest?.relativeGap ?? 0);
  const experimentBonus = result.experiment || result.coverExperiment ? 1.15 : 1;
  return result.decision.confidence * (1 + Math.min(gap, 2)) * experimentBonus;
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
}): Promise<PortfolioOptimizationResult> {
  const listings = input.items.map((item) => item.listing);
  const itemsToAnalyze = input.analysisLimit === undefined
    ? input.items
    : input.items.slice(0, input.analysisLimit);
  const results = await Promise.all(itemsToAnalyze.map(async (item) => {
    const result = await optimizeListing({
      target: item.listing, listings, properties: input.properties,
      windows: input.windows, leads: input.leads,
      currentContent: item.currentContent, facts: item.facts, ...(item.media ? { media:item.media } : {}),
      copywriter: input.copywriter, createdAt: input.createdAt,
      baselineFrom: input.baselineFrom, baselineTo: input.baselineTo,
      testFrom: input.testFrom, testTo: input.testTo,
    });
    return {
      listingId: item.listing.id, propertyId: item.listing.propertyId,
      priorityScore: priority(result), result, card: toOperatorActionCard(result),
    };
  }));

  const actionable = results.filter((item) => item.result.decision)
    .sort((a,b) => b.priorityScore - a.priorityScore);
  const limit = Math.max(1, input.limit ?? 10);
  return {
    analyzed: results.length,
    actionable: actionable.length,
    queue: actionable.slice(0, limit),
    observing: results.filter((item) => !item.result.decision),
  };
}
