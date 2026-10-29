import type { ContentVersion, LeadEvent, Listing, PlatformMetricWindow, Property } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "../content/content-engine.js";
import type { CopywriterModel } from "../content/ai-copywriter.js";
import { analyzeAndDecide, type AnalyzeAndDecideResult } from "../decisions/analyze-and-decide.js";
import { proposeStrategyContent, type StrategyContentProposal } from "../decisions/strategy-content-proposal.js";
import { buildContentExperimentBundle, type ContentExperimentBundle } from "../decisions/content-experiment-bundle.js";
import { proposeCoverExperiment, type CoverExperimentProposal } from "../decisions/cover-experiment-proposal.js";
import type { ListingMediaCandidate } from "../content/cover-intelligence.js";
import type { ExperimentLearningProvider } from "./experiment-learning-provider.js";
import { experimentFactorCandidatesByStage, selectExperimentFactor, type ExperimentFactorSelection } from "../learning/experiment-factor-policy.js";

export interface ListingOptimizationCycleResult {
  analysis: AnalyzeAndDecideResult["analysis"];
  strategy: AnalyzeAndDecideResult["strategy"];
  decision?: AnalyzeAndDecideResult["decision"];
  proposal?: StrategyContentProposal;
  experiment?: ContentExperimentBundle;
  coverExperiment?: CoverExperimentProposal;
  status: "OBSERVE" | "READY_FOR_REVIEW";
  summary: string;
  factorSelection?: ExperimentFactorSelection;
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
  media?: readonly ListingMediaCandidate[];
  createdAt: string;
  baselineFrom: string;
  baselineTo: string;
  testFrom: string;
  testTo: string;
  blockedByActiveExperiment?: boolean;
  learningProvider?: ExperimentLearningProvider;
}): Promise<ListingOptimizationCycleResult> {
  const result = analyzeAndDecide(input);
  if (!result.decision) {
    return { analysis: result.analysis, strategy: result.strategy, status: "OBSERVE", summary: result.strategy.nextAction };
  }
  if (input.blockedByActiveExperiment) {
    return {
      analysis: result.analysis,
      strategy: result.strategy,
      decision: result.decision,
      status: "READY_FOR_REVIEW",
      summary: "Для объявления уже идет эксперимент; новую мутацию до его завершения не генерируем.",
    };
  }
  const property = input.properties.find((p) => p.id === input.target.propertyId);
  if (!property) throw new Error("Target property not found");
  const stage = result.analysis.weakest!.stage;
  let factorEvidence;
  if (input.learningProvider) {
    try {
      factorEvidence = await input.learningProvider.loadFactorEvidence(stage, property);
    } catch {
      // Learning is advisory: storage/read failures must not stop the daily optimizer.
      factorEvidence = undefined;
    }
  }
  const factorSelection = selectExperimentFactor({
    stage,
    defaultFactor: experimentFactorCandidatesByStage[stage][0]!,
    evidence: factorEvidence,
  });
  if (factorSelection.factor === "COVER" && result.strategy.primaryLevers.includes("COVER") && input.media?.length) {
    const coverExperiment = proposeCoverExperiment({ decision: result.decision, media: input.media,
      baselineFrom: input.baselineFrom, baselineTo: input.baselineTo, testFrom: input.testFrom, testTo: input.testTo });
    if (coverExperiment) return { analysis: result.analysis, strategy: result.strategy, decision: result.decision,
      coverExperiment, factorSelection, status:"READY_FOR_REVIEW", summary: coverExperiment.recommendation.reason };
  }
  const proposal = await proposeStrategyContent({
    model: input.copywriter, strategy: result.strategy, decision: result.decision,
    property, current: input.currentContent, facts: input.facts,
    ...(factorSelection.factor === "TITLE" || factorSelection.factor === "DESCRIPTION" || factorSelection.factor === "OFFER"
      ? { preferredFactor: factorSelection.factor }
      : {}),
  });
  if (!proposal) {
    return { analysis: result.analysis, strategy: result.strategy, decision: result.decision, factorSelection, status: "READY_FOR_REVIEW", summary: result.strategy.nextAction };
  }
  const experiment = buildContentExperimentBundle({
    decision: result.decision, proposal,
    baselineFrom: input.baselineFrom, baselineTo: input.baselineTo,
    testFrom: input.testFrom, testTo: input.testTo,
  });
  return {
    analysis: result.analysis, strategy: result.strategy, decision: result.decision,
    proposal, experiment, factorSelection, status: "READY_FOR_REVIEW",
    summary: `${result.strategy.diagnosis} Следующее действие: ${result.strategy.nextAction}`,
  };
}
