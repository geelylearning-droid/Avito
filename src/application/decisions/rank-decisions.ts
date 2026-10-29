import type { Decision } from "../../domain/model.js";
import type { EconomicPriority } from "./economic-priority.js";

export interface RankedDecision {
  decision: Decision;
  priorityScore: number;
  economic?: EconomicPriority;
}

export function rankDecisions(
  decisions: readonly Decision[],
  economics: readonly EconomicPriority[] = [],
): RankedDecision[] {
  const byId = new Map(economics.map((e) => [e.decisionId,e]));
  return decisions.map((decision) => {
    const economic = byId.get(decision.id);
    const value = economic?.evidenceComplete ? economic.expectedValueKopecks ?? 0 : 0;
    const valueWeight = value > 0 ? Math.log10(value + 10) : 1;
    const riskPenalty = decision.risk === "LOW" ? 1 :
      decision.risk === "MEDIUM" ? 0.75 : decision.risk === "HIGH" ? 0.4 : 0.1;
    const evidencePenalty = economic && !economic.evidenceComplete ? 0.5 : 1;
    return {
      decision,
      economic,
      priorityScore: decision.confidence * valueWeight * riskPenalty * evidencePenalty,
    };
  }).sort((a,b) => b.priorityScore-a.priorityScore);
}
