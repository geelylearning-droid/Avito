import type { Decision } from "../../domain/model.js";

export interface RankedDecision {
  decision: Decision;
  priorityScore: number;
}

function economicEvidence(decision: Decision): number {
  const effect = decision.expectedEffect;
  const value = effect.expectedValueKopecks;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

export function rankDecisions(decisions: readonly Decision[]): RankedDecision[] {
  return decisions
    .map((decision) => {
      const economic = economicEvidence(decision);
      const evidenceWeight = economic > 0 ? Math.log10(economic + 10) : 1;
      const riskPenalty =
        decision.risk === "LOW" ? 1 :
        decision.risk === "MEDIUM" ? 0.75 :
        decision.risk === "HIGH" ? 0.4 : 0.1;

      return {
        decision,
        priorityScore: decision.confidence * evidenceWeight * riskPenalty,
      };
    })
    .sort((a, b) => b.priorityScore - a.priorityScore);
}
