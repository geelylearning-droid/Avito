import type { ExperimentConfidence, ExperimentEvaluation } from "./promotion-experiment.js";
import type { ISODateTime, UUID } from "../../domain/model.js";

export type PatternStatus = "INSUFFICIENT_DATA" | "CORRELATION" | "HYPOTHESIS" | "VALIDATED" | "REJECTED" | "STALE";

export interface PromotionPattern {
  id: UUID;
  sourceExperimentId: UUID;
  scopeKey?: string;
  statement: string;
  status: PatternStatus;
  effect: number;
  confidence: ExperimentConfidence;
  causalEligible: boolean;
  sample: { treatment: number; control: number };
  observedAt: ISODateTime;
  validatedAt?: ISODateTime;
  staleAfter?: ISODateTime;
  limitations: string[];
}

function addDays(iso: ISODateTime, days: number): ISODateTime {
  return new Date(new Date(iso).getTime() + days * 86_400_000).toISOString();
}

export function patternFromPromotionEvaluation(
  evaluation: ExperimentEvaluation,
  observedAt: ISODateTime,
  id: UUID,
  staleAfterDays = 30,
  scopeKey?: string,
): PromotionPattern {
  if (staleAfterDays <= 0 || !Number.isFinite(staleAfterDays)) {
    throw new Error("staleAfterDays must be positive");
  }

  const candidate = evaluation.patternCandidate;
  const status: PatternStatus =
    evaluation.confidence === "INSUFFICIENT_DATA" ? "INSUFFICIENT_DATA" :
    candidate?.status === "VALIDATED" ? "VALIDATED" :
    candidate?.status === "REJECTED" ? "REJECTED" :
    evaluation.status === "RUNNING" ? "HYPOTHESIS" :
    "CORRELATION";

  return {
    id,
    sourceExperimentId: evaluation.experimentId,
    scopeKey,
    statement: candidate?.statement ?? "Экономический эффект промотирования пока не подтвержден",
    status,
    effect: candidate?.effect ?? 0,
    confidence: evaluation.confidence,
    causalEligible: false,
    sample: evaluation.sampleSize,
    observedAt,
    validatedAt: status === "VALIDATED" ? observedAt : undefined,
    staleAfter: addDays(observedAt, staleAfterDays),
    limitations: candidate?.limitations ?? ["Недостаточно данных для надежного вывода"],
  };
}

export function refreshPatternStatus(
  pattern: PromotionPattern,
  now: ISODateTime,
): PromotionPattern {
  if (pattern.status === "VALIDATED" && pattern.staleAfter && now >= pattern.staleAfter) {
    return { ...pattern, status: "STALE" };
  }
  return pattern;
}
