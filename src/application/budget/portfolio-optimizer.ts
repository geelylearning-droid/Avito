import type { Decision } from "../../domain/model.js";
import type { EconomicPriority } from "../decisions/economic-priority.js";

export interface BudgetCandidate {
  decision: Decision;
  economic: EconomicPriority;
  requestedKopecks: number;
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
    const roi = (value - candidate.requestedKopecks) / candidate.requestedKopecks;
    if (roi <= 0) {
      skipped.push({ decisionId: candidate.decision.id, reason: "non_positive_expected_roi" });
      return [];
    }
    return [{ candidate, value, roi }];
  }).sort((a, b) => b.roi - a.roi || b.value - a.value);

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
