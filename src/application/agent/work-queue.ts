import type { Decision } from "../../domain/model.js";

export type QueuePriority = "CRITICAL" | "HIGH" | "NORMAL" | "LOW";

export interface WorkQueueItem {
  decision: Decision;
  priority: QueuePriority;
  priorityScore: number;
  reason: string;
  requiresApproval: boolean;
}

const riskWeight: Record<Decision["risk"], number> = {
  LOW: 1,
  MEDIUM: 0.75,
  HIGH: 0.4,
  CRITICAL: 0.1,
};

export function buildWorkQueue(decisions: readonly Decision[]): WorkQueueItem[] {
  return decisions.map((decision) => {
    const evidenceCount = decision.evidence.length;
    const confidence = Math.max(0, Math.min(1, decision.confidence));
    const risk = riskWeight[decision.risk];
    const approval = decision.recommendedAction.mutationAllowed === true;
    const score = confidence * risk * (1 + Math.log10(1 + evidenceCount));
    const priority: QueuePriority =
      score >= 0.8 ? "CRITICAL" :
      score >= 0.55 ? "HIGH" :
      score >= 0.3 ? "NORMAL" : "LOW";

    return {
      decision,
      priority,
      priorityScore: score,
      reason: "confidence=" + confidence.toFixed(2) + ", evidence=" + evidenceCount + ", risk=" + decision.risk,
      requiresApproval: approval || decision.autonomyLevel !== "L3",
    };
  }).sort((a, b) =>
    b.priorityScore - a.priorityScore || b.decision.confidence - a.decision.confidence
  );
}
