import type { TitleExperimentEvaluation, TitleExperimentPlan } from "../competitive-intelligence/title-experiment.js";
import type { DescriptionExperimentPlan } from "./description-experiment.js";
import type { DescriptionExperimentEvaluation } from "./description-experiment-evaluation.js";

export type CreativeExperimentComponent = "TITLE" | "DESCRIPTION";
export type CreativeExperimentSource = "TITLE_EXPERIMENT" | "DESCRIPTION_EXPERIMENT";
export type CreativeExperimentLifecycle = "PLANNED" | "RUNNING" | "EVALUATED" | "CLOSED" | "CONTAMINATED" | "CANCELLED";
export type CreativeExperimentEvidence =
  | "NOT_EVALUATED"
  | "INSUFFICIENT_DATA"
  | "MATCHED_LISTING_COMPARISON"
  | "OBSERVATION_ONLY"
  | "NOT_EVALUABLE";

export interface CreativeExperimentVersionAssignment {
  listingId: string;
  arm: "CONTROL" | "VARIANT";
  contentVersionId: string;
}

export interface CreativeExperimentSummary {
  id: string;
  source: CreativeExperimentSource;
  component: CreativeExperimentComponent;
  lifecycle: CreativeExperimentLifecycle;
  design: "MATCHED_LISTING";
  experimentalUnit: "LISTING";
  plannedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  matchedPairs: number;
  controlListings: number;
  variantListings: number;
  primaryMetric: "CTR" | "VIEW_TO_CONTACT_RATE";
  assignments: CreativeExperimentVersionAssignment[];
  evaluationStatus: string | null;
  evidence: CreativeExperimentEvidence;
  causalClaimAllowed: false;
  metrics?: {
    control: { listings: number; denominator: number; numerator: number; rate: number | null };
    variant: { listings: number; denominator: number; numerator: number; rate: number | null };
    liftPercentagePoints: number | null;
    pValue?: number | null;
  };
  sourceProvenance?: {
    classification: string;
    authenticated: false;
  };
  limitations: string[];
}

export interface TitleExperimentReadInput {
  id: string;
  status: "PLANNED" | "RUNNING" | "EVALUATED" | "CANCELLED";
  plan: TitleExperimentPlan;
  evaluation: TitleExperimentEvaluation | null;
  plannedAt: string;
  startedAt: string | null;
  evaluatedAt: string | null;
}

export interface DescriptionExperimentReadInput {
  id: string;
  status: "PLANNED" | "RUNNING" | "CONTAMINATED" | "CLOSED" | "CANCELLED";
  plan: DescriptionExperimentPlan;
  plannedAt: string;
  startedAt: string | null;
  closedAt: string | null;
  latestEvaluation?: {
    evaluatedAt: string;
    integrity: "VERIFIED" | "MISMATCH";
    result: DescriptionExperimentEvaluation;
  } | null;
}

const titleLifecycle = (status: TitleExperimentReadInput["status"]): CreativeExperimentLifecycle => status;
const descriptionLifecycle = (status: DescriptionExperimentReadInput["status"]): CreativeExperimentLifecycle => status;

function titleEvidence(evaluation: TitleExperimentEvaluation | null): CreativeExperimentEvidence {
  if (!evaluation) return "NOT_EVALUATED";
  if (evaluation.status === "INSUFFICIENT_DATA") return "INSUFFICIENT_DATA";
  return "MATCHED_LISTING_COMPARISON";
}

export function summarizeTitleExperiment(input: TitleExperimentReadInput): CreativeExperimentSummary {
  const evaluation = input.evaluation;
  const assignments = input.plan.assignments.map((item) => ({
    listingId: item.listingId,
    arm: item.arm,
    contentVersionId: item.contentVersionId,
  }));
  return {
    id: input.id,
    source: "TITLE_EXPERIMENT",
    component: "TITLE",
    lifecycle: titleLifecycle(input.status),
    design: "MATCHED_LISTING",
    experimentalUnit: "LISTING",
    plannedAt: input.plannedAt,
    startedAt: input.startedAt,
    completedAt: input.evaluatedAt,
    matchedPairs: input.plan.matchedPairs,
    controlListings: input.plan.controlListings,
    variantListings: input.plan.variantListings,
    primaryMetric: "CTR",
    assignments,
    evaluationStatus: evaluation?.status ?? null,
    evidence: titleEvidence(evaluation),
    causalClaimAllowed: false,
    ...(evaluation ? {
      metrics: {
        control: {
          listings: evaluation.control.listings,
          denominator: evaluation.control.impressions,
          numerator: evaluation.control.views,
          rate: evaluation.control.ctr,
        },
        variant: {
          listings: evaluation.variant.listings,
          denominator: evaluation.variant.impressions,
          numerator: evaluation.variant.views,
          rate: evaluation.variant.ctr,
        },
        liftPercentagePoints: evaluation.ctrLiftPercentagePoints,
        pValue: evaluation.ctrPValue,
      },
    } : {}),
    limitations: [
      "Единица эксперимента — объявление, а не отдельный пользователь; это matched-listing comparison, не visitor-level A/B.",
      "Статистическая значимость не устраняет остаточные различия объектов, выдачи и внешних условий.",
      "Результат не доказывает улучшение органического ранжирования или CTR по отдельному поисковому запросу.",
      "causalClaimAllowed=false: не переносить вывод на весь портфель без повторной проверки.",
      ...(evaluation?.limitations ?? []),
    ],
  };
}

export function summarizeDescriptionExperiment(input: DescriptionExperimentReadInput): CreativeExperimentSummary {
  const evaluation = input.latestEvaluation?.result;
  const assignments = input.plan.assignments.map((item) => ({
    listingId: item.listingId,
    arm: item.arm,
    contentVersionId: item.contentVersionId,
  }));
  const evidence: CreativeExperimentEvidence = !evaluation
    ? "NOT_EVALUATED"
    : input.latestEvaluation?.integrity !== "VERIFIED" || evaluation.status === "NOT_EVALUABLE"
      ? "NOT_EVALUABLE"
      : evaluation.status === "OBSERVATION_ONLY"
        ? "OBSERVATION_ONLY"
        : "NOT_EVALUABLE";
  const trustedObservation = evidence === "OBSERVATION_ONLY" ? evaluation : null;
  return {
    id: input.id,
    source: "DESCRIPTION_EXPERIMENT",
    component: "DESCRIPTION",
    lifecycle: descriptionLifecycle(input.status),
    design: "MATCHED_LISTING",
    experimentalUnit: "LISTING",
    plannedAt: input.plannedAt,
    startedAt: input.startedAt,
    completedAt: input.closedAt,
    matchedPairs: input.plan.matchedPairs,
    controlListings: input.plan.controlListings,
    variantListings: input.plan.variantListings,
    primaryMetric: "VIEW_TO_CONTACT_RATE",
    assignments,
    evaluationStatus: evaluation?.status ?? null,
    evidence,
    causalClaimAllowed: false,
    ...(trustedObservation ? {
      metrics: {
        control: {
          listings: trustedObservation.control.listings,
          denominator: trustedObservation.control.views,
          numerator: trustedObservation.control.contacts,
          rate: trustedObservation.control.rate,
        },
        variant: {
          listings: trustedObservation.variant.listings,
          denominator: trustedObservation.variant.views,
          numerator: trustedObservation.variant.contacts,
          rate: trustedObservation.variant.rate,
        },
        liftPercentagePoints: trustedObservation.meanPairedLiftPercentagePoints,
      },
      sourceProvenance: {
        classification: trustedObservation.sourceProvenance.classification,
        authenticated: false as const,
      },
    } : {}),
    limitations: [
      "Описание оценивается только как OBSERVATION_ONLY; evaluator не определяет победителя и не устанавливает причинный эффект.",
      "MANUAL_VERIFIED / AVITO_API — метки источника, а не независимая аутентификация источника платформой.",
      "Проверка SHA-256 CSV подтверждает целостность загруженных байтов, но не истинность значений и не соответствие строки данным Avito.",
      "Единица эксперимента — объявление, а не отдельный пользователь.",
      "causalClaimAllowed=false.",
      ...(evaluation?.limitations ?? []),
      ...(input.latestEvaluation?.integrity === "MISMATCH" ? ["Нарушена целостность сохранённой истории снимков метрик; результат нельзя использовать."] : []),
    ],
  };
}

export function buildCreativeExperimentReadModel(input: {
  titles?: readonly TitleExperimentReadInput[];
  descriptions?: readonly DescriptionExperimentReadInput[];
}): CreativeExperimentSummary[] {
  return [
    ...(input.titles ?? []).map(summarizeTitleExperiment),
    ...(input.descriptions ?? []).map(summarizeDescriptionExperiment),
  ].sort((a, b) => b.plannedAt.localeCompare(a.plannedAt) || a.id.localeCompare(b.id));
}
