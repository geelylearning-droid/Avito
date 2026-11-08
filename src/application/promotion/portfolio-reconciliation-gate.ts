import type { PromotionExecutionBatch } from "./portfolio-execution-batch.js";

export type PromotionChildExecutionState = "PENDING" | "SUCCEEDED" | "FAILED" | "UNCERTAIN";

export interface PromotionBatchProgress {
  childStates: Readonly<Record<string, PromotionChildExecutionState>>;
}

export interface PromotionBatchGate {
  nextChildIds: string[];
  status: "BLOCKED" | "CUTS_PENDING" | "ADDS_PENDING" | "SUCCEEDED" | "FAILED" | "UNCERTAIN";
  reason: string;
}

export function evaluatePromotionBatchGate(batch: PromotionExecutionBatch, progress: PromotionBatchProgress): PromotionBatchGate {
  if (batch.blockers.length > 0 || batch.executable !== false) {
    return { nextChildIds: [], status: "BLOCKED", reason: "batch_preflight_not_clear" };
  }
  const knownIds = new Set(batch.children.map((child) => child.id));
  if (Object.keys(progress.childStates).some((id) => !knownIds.has(id))) {
    return { nextChildIds: [], status: "BLOCKED", reason: "unknown_child_execution_state" };
  }
  const validStates = new Set<PromotionChildExecutionState>(["PENDING", "SUCCEEDED", "FAILED", "UNCERTAIN"]);
  if (Object.values(progress.childStates).some((value) => !validStates.has(value))) {
    return { nextChildIds: [], status: "BLOCKED", reason: "invalid_child_execution_state" };
  }
  const state = (id: string): PromotionChildExecutionState => progress.childStates[id] ?? "PENDING";
  const cuts = batch.children.filter((child) => child.phase === "CUT");
  const adds = batch.children.filter((child) => child.phase === "ADD");

  if (cuts.some((child) => state(child.id) === "FAILED")) return { nextChildIds: [], status: "FAILED", reason: "cut_failed" };
  if (cuts.some((child) => state(child.id) === "UNCERTAIN")) return { nextChildIds: [], status: "UNCERTAIN", reason: "cut_requires_reconciliation" };
  const pendingCuts = cuts.filter((child) => state(child.id) === "PENDING").map((child) => child.id);
  if (pendingCuts.length) return { nextChildIds: pendingCuts, status: "CUTS_PENDING", reason: "execute_and_reconcile_cuts_first" };

  if (adds.some((child) => state(child.id) === "FAILED")) return { nextChildIds: [], status: "FAILED", reason: "addition_failed" };
  if (adds.some((child) => state(child.id) === "UNCERTAIN")) return { nextChildIds: [], status: "UNCERTAIN", reason: "addition_requires_reconciliation" };
  const pendingAdds = adds.filter((child) => state(child.id) === "PENDING").map((child) => child.id);
  if (pendingAdds.length) return { nextChildIds: pendingAdds, status: "ADDS_PENDING", reason: "cuts_confirmed_before_additions" };

  return { nextChildIds: [], status: "SUCCEEDED", reason: "all_children_reconciled_to_exact_target_state" };
}
