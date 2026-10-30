import type { ActionPlan, ISODateTime, UUID } from "../../domain/model.js";
import { buildPromotionExperiment, type PromotionExperiment } from "./promotion-experiment.js";

export interface BuildBudgetExperimentInput {
  actionPlan: ActionPlan;
  controlListingIds: readonly UUID[];
  scopeKey?: string;
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  createdAt: ISODateTime;
  minimumRelativeLift?: number;
}

export function buildPromotionExperimentForBudgetPlan(
  input: BuildBudgetExperimentInput,
): PromotionExperiment {
  if (input.actionPlan.actionType !== "AVITO_REALLOCATE_PROMOTION_BUDGET") {
    throw new Error("Budget experiment requires an AVITO_REALLOCATE_PROMOTION_BUDGET action plan");
  }

  const allocations = input.actionPlan.payload.allocations;
  if (!Array.isArray(allocations)) {
    throw new Error("Budget action plan has no allocations for experiment treatment");
  }

  const treatmentListingIds = allocations
    .map((item) => (item && typeof item === "object" ? (item as Record<string, unknown>).listingId : undefined))
    .filter((id): id is string => typeof id === "string" && id.length > 0);

  if (treatmentListingIds.length === 0) {
    throw new Error("Budget action plan has no positive treatment allocations");
  }

  const uniqueTreatmentIds = [...new Set(treatmentListingIds)];
  const uniqueControlIds = [...new Set(input.controlListingIds)];
  if (uniqueTreatmentIds.some((id) => uniqueControlIds.includes(id))) {
    throw new Error("Experiment control group overlaps treatment allocations");
  }

  return buildPromotionExperiment({
    actionPlanId: input.actionPlan.id,
    decisionId: input.actionPlan.decisionId,
    treatmentListingIds: uniqueTreatmentIds,
    controlListingIds: uniqueControlIds,
    scopeKey: input.scopeKey,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    createdAt: input.createdAt,
    minimumRelativeLift: input.minimumRelativeLift,
  });
}
