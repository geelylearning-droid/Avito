export type WorkCycleState =
  | "OBSERVE"
  | "ANALYZE"
  | "DECIDE"
  | "PREFLIGHT"
  | "AWAIT_APPROVAL"
  | "EXECUTE"
  | "RECONCILE"
  | "MEASURE"
  | "LEARN"
  | "REPORT"
  | "BLOCKED"
  | "COMPLETE";

const transitions: Record<WorkCycleState, readonly WorkCycleState[]> = {
  OBSERVE: ["ANALYZE", "BLOCKED"],
  ANALYZE: ["DECIDE", "BLOCKED"],
  DECIDE: ["PREFLIGHT", "BLOCKED"],
  PREFLIGHT: ["AWAIT_APPROVAL", "EXECUTE", "BLOCKED"],
  AWAIT_APPROVAL: ["EXECUTE", "BLOCKED"],
  EXECUTE: ["RECONCILE", "MEASURE", "BLOCKED"],
  RECONCILE: ["MEASURE", "BLOCKED"],
  MEASURE: ["LEARN", "REPORT", "BLOCKED"],
  LEARN: ["REPORT", "OBSERVE", "BLOCKED"],
  REPORT: ["OBSERVE", "COMPLETE"],
  BLOCKED: ["OBSERVE", "COMPLETE"],
  COMPLETE: [],
};

export interface WorkCycle {
  id: string;
  state: WorkCycleState;
  updatedAt: string;
  reason?: string;
}

export function canTransition(from: WorkCycleState, to: WorkCycleState): boolean {
  return transitions[from].includes(to);
}

export function transitionCycle(
  cycle: WorkCycle,
  to: WorkCycleState,
  updatedAt: string,
  reason?: string,
): WorkCycle {
  if (!canTransition(cycle.state, to)) {
    throw new Error(`Invalid work-cycle transition: ${cycle.state} -> ${to}`);
  }
  return { ...cycle, state: to, updatedAt, ...(reason === undefined ? {} : { reason }) };
}

export function nextAfterPreflight(status: "READY" | "NEEDS_HUMAN_REVIEW" | "BLOCKED", requiresApproval: boolean): WorkCycleState {
  if (status === "BLOCKED") return "BLOCKED";
  if (status === "NEEDS_HUMAN_REVIEW" || requiresApproval) return "AWAIT_APPROVAL";
  return "EXECUTE";
}

export function nextAfterExecution(result: "SUCCEEDED" | "FAILED" | "UNCERTAIN"): WorkCycleState {
  if (result === "UNCERTAIN") return "RECONCILE";
  if (result === "FAILED") return "MEASURE";
  return "MEASURE";
}
