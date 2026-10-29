import type { ContentVersion, LeadEvent, Listing, PlatformMetricWindow, Property } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "../content/content-engine.js";
import type { CopywriterModel } from "../content/ai-copywriter.js";
import { analyzeAndDecide, type AnalyzeAndDecideResult } from "../decisions/analyze-and-decide.js";
import { proposeStrategyContent, type StrategyContentProposal } from "../decisions/strategy-content-proposal.js";
import { buildContentExperimentBundle, type ContentExperimentBundle } from "../decisions/content-experiment-bundle.js";

export interface ListingOptimizationCycleResult {
  analysis: AnalyzeAndDecideResult["analysis"];
  strategy: AnalyzeAndDecideResult["strategy"];
  decision?: AnalyzeAndDecideResult["decision"];
  proposal?: StrategyContentProposal;
  experiment?: ContentExperimentBundle;
  status: "OBSERVE" | "READY_FOR_REVIEW";
  summary: string;
}

export async function optimizeListing(input: {
  target: Listing;
  listings: readonly Listing[];
  properties: readonly Property[];
  windows: readonly PlatformMetricWindow[];
  leads: readonly LeadEvent[];
  currentContent: ContentVersion;
  facts: readonly VerifiedPropertyFact[];
  copywriter: CopywriterModel;
  createdAt: string;
  baselineFrom: string;
  baselineTo: string;
  testFrom: string;
  testTo: string;
}): Promise<ListingOptimizationCycleResult> {
  const result = analyzeAndDecide(input);
  if (!result.decision) {
    return { analysis: result.analysis, strategy: result.strategy, status: "OBSERVE", summary: result.strategy.nextAction };
  }
  const property = input.properties.find((p) => p.id === input.target.propertyId);
  if (!property) throw new Error("Target property not found");
  const proposal = await proposeStrategyContent({
    model: input.copywriter, strategy: result.strategy, decision: result.decision,
    property, current: input.currentContent, facts: input.facts,
  });
  if (!proposal) {
    return { analysis: result.analysis, strategy: result.strategy, decision: result.decision, status: "READY_FOR_REVIEW", summary: result.strategy.nextAction };
  }
  const experiment = buildContentExperimentBundle({
    decision: result.decision, proposal,
    baselineFrom: input.baselineFrom, baselineTo: input.baselineTo,
    testFrom: input.testFrom, testTo: input.testTo,
  });
  return {
    analysis: result.analysis, strategy: result.strategy, decision: result.decision,
    proposal, experiment, status: "READY_FOR_REVIEW",
    summary: `${result.strategy.diagnosis} Следующее действие: ${result.strategy.nextAction}`,
  };
}
