import type { Decision } from "../../domain/model.js";
import type { EconomicPriority } from "../decisions/economic-priority.js";
import type { MarginalRomiEstimate } from "../analytics/unit-economics.js";
import { confidenceAdjustedMarginalRomi } from "./economic-score.js";

export interface BudgetCandidate {
  decision: Decision;
  economic: EconomicPriority;
  requestedKopecks: number;
  marginal?: MarginalRomiEstimate;
}

export interface PortfolioBudgetPlan {
  budgetKopecks: number;
  allocatedKopecks: number;
  remainingKopecks: number;
  allocations: Array<{
    decisionId: string;
    allocatedKopecks: number;
    expectedValueKopecks: number;
    expectedRoi: number;
    confidenceAdjustedScore: number;
  }>;
  skipped: Array<{ decisionId: string; reason: string }>;
  executionAllowed: false;
}

export function optimizePortfolioBudget(
  budgetKopecks: number,
  perActionCapKopecks: number,
  candidates: readonly BudgetCandidate[],
): PortfolioBudgetPlan {
  if (!Number.isSafeInteger(budgetKopecks) || !Number.isSafeInteger(perActionCapKopecks) ||
      budgetKopecks < 0 || perActionCapKopecks < 0) throw new Error("Invalid budget cap");

  let remaining = budgetKopecks;
  const allocations: PortfolioBudgetPlan["allocations"] = [];
  const skipped: PortfolioBudgetPlan["skipped"] = [];

  const eligible = candidates.flatMap((candidate) => {
    const value = candidate.economic.expectedValueKopecks;
    if (candidate.marginal && !candidate.marginal.eligible) {
      skipped.push({ decisionId: candidate.decision.id, reason: candidate.marginal.reason ?? "marginal_romi_ineligible" });
      return [];
    }
    if (candidate.marginal && candidate.marginal.additionalSpendKopecks !== candidate.requestedKopecks) {
      skipped.push({ decisionId: candidate.decision.id, reason: "marginal_spend_mismatch" });
      return [];
    }
    if (!candidate.economic.evidenceComplete || value === undefined) {
      skipped.push({ decisionId: candidate.decision.id, reason: "incomplete_economic_evidence" });
      return [];
    }
    if (!Number.isSafeInteger(candidate.requestedKopecks) || candidate.requestedKopecks <= 0 || candidate.requestedKopecks > perActionCapKopecks) {
      skipped.push({ decisionId: candidate.decision.id, reason: "budget_guardrail" });
      return [];
    }
    if (!Number.isSafeInteger(value) || value < 0) {
      skipped.push({ decisionId: candidate.decision.id, reason: "invalid_expected_value" });
      return [];
    }
    const roi = candidate.marginal?.marginalRomi ?? (value - candidate.requestedKopecks) / candidate.requestedKopecks;
    if (roi <= 0) {
      skipped.push({ decisionId: candidate.decision.id, reason: "non_positive_expected_roi" });
      return [];
    }
    const score = candidate.marginal ? confidenceAdjustedMarginalRomi(roi, candidate.marginal.confidence >= 0.85 ? "HIGH" : candidate.marginal.confidence >= 0.6 ? "MEDIUM" : "LOW") : roi;
    return [{ candidate, value, roi, score }];
  }).sort((a, b) => b.score - a.score || b.roi - a.roi || b.value - a.value);

  for (const item of eligible) {
    if (item.candidate.requestedKopecks > remaining) {
      skipped.push({ decisionId: item.candidate.decision.id, reason: "insufficient_remaining_budget" });
      continue;
    }
    allocations.push({
      decisionId: item.candidate.decision.id,
      allocatedKopecks: item.candidate.requestedKopecks,
      expectedValueKopecks: item.value,
      expectedRoi: item.roi,
      confidenceAdjustedScore: item.score,
    });
    remaining -= item.candidate.requestedKopecks;
  }

  return {
    budgetKopecks,
    allocatedKopecks: budgetKopecks - remaining,
    remainingKopecks: remaining,
    allocations,
    skipped,
    executionAllowed: false,
  };
}
