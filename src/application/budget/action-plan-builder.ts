import { createHash, randomUUID } from "node:crypto";
import type { ActionPlan, Decision } from "../../domain/model.js";
import type { PortfolioBudgetPlan } from "./portfolio-optimizer.js";

export function buildBudgetActionPlans(input: {
  budgetPlan: PortfolioBudgetPlan;
  decisions: readonly Decision[];
  createdAt: string;
  expiresAt: string;
}): ActionPlan[] {
  if (input.budgetPlan.executionAllowed !== false) {
    throw new Error("Budget plan execution permission must be explicitly disabled");
  }
  const createdMs=Date.parse(input.createdAt);
  const expiresMs=Date.parse(input.expiresAt);
  if(!Number.isFinite(createdMs)||!Number.isFinite(expiresMs)||expiresMs<=createdMs) {
    throw new Error("Invalid budget action plan lifetime");
  }
  const decisions = new Map(input.decisions.map((d) => [d.id, d]));
  return input.budgetPlan.allocations.flatMap((allocation) => {
    const decision = decisions.get(allocation.decisionId);
    if (!decision) return [];
    const payload = {
      recommendation: decision.recommendedAction,
      allocatedKopecks: allocation.allocatedKopecks,
      expectedValueKopecks: allocation.expectedValueKopecks,
      expectedRoi: allocation.expectedRoi,
      confidenceAdjustedScore: allocation.confidenceAdjustedScore,
      executionMode: "APPROVAL_REQUIRED",
    };
    const payloadHash = createHash("sha256")
      .update(JSON.stringify(payload))
      .digest("hex");
    const plan: ActionPlan = {
      id: randomUUID(),
      decisionId: decision.id,
      actionType: "PORTFOLIO_BUDGET_ACTION",
      target: {
        ...(decision.propertyId ? { propertyId: decision.propertyId } : {}),
        ...(decision.listingId ? { listingId: decision.listingId } : {}),
      },
      payload,
      payloadHash,
      preconditions: {
        decisionConfidence: decision.confidence,
        risk: decision.risk,
        budgetPlanExecutionAllowed: input.budgetPlan.executionAllowed,
      },
      maxCommitmentKopecks: allocation.allocatedKopecks,
      idempotencyKey: "portfolio:" + decision.id + ":" + allocation.allocatedKopecks,
      requiresApproval: true,
      expiresAt: input.expiresAt,
      createdAt: input.createdAt,
    };
    return [plan];
  });
}
