import { randomUUID } from "node:crypto";
import type { FunnelSnapshot } from "../analytics/funnel.js";
import { funnelRates, type FunnelStage } from "../analytics/bottlenecks.js";
import { evaluateOutcome, type DecisionOutcome } from "../learning/outcome-evaluator.js";
import type { ExperimentPlan } from "./experiment-planner.js";

function denominator(f: FunnelSnapshot, stage: FunnelStage): number | undefined {
  switch (stage) {
    case "IMPRESSION_TO_VIEW": return f.impressions;
    case "VIEW_TO_CONTACT": return f.views;
    case "CONTACT_TO_QUALIFIED": return f.contacts;
    case "QUALIFIED_TO_VIEWING": return f.qualifiedLeads;
    case "VIEWING_TO_RESERVATION": return f.viewings;
    case "RESERVATION_TO_DEAL": return f.reservations;
  }
}

export function evaluateExperiment(input: {
  plan: ExperimentPlan;
  baseline: FunnelSnapshot;
  observed: FunnelSnapshot;
  evaluatedAt: string;
}): DecisionOutcome {
  const ratesBefore = funnelRates(input.baseline);
  const ratesAfter = funnelRates(input.observed);
  return evaluateOutcome({
    id: randomUUID(),
    decisionId: input.plan.decisionId,
    metric: input.plan.primaryMetric,
    baseline: { value: ratesBefore[input.plan.primaryMetric], denominator: denominator(input.baseline, input.plan.primaryMetric) },
    observed: { value: ratesAfter[input.plan.primaryMetric], denominator: denominator(input.observed, input.plan.primaryMetric) },
    evaluatedAt: input.evaluatedAt,
    minimumDenominator: input.plan.minimumDenominator,
    materialChange: input.plan.materialChange,
  });
}
