import { randomUUID } from "node:crypto";
import type { ISODateTime, MoneyKopecks, UUID } from "../../domain/model.js";

export type ExperimentStatus = "PLANNED" | "RUNNING" | "COMPLETED" | "INSUFFICIENT_DATA" | "VALIDATED" | "REJECTED" | "STALE";
export type ExperimentConfidence = "INSUFFICIENT_DATA" | "LOW" | "MEDIUM" | "HIGH";

export interface PromotionExperiment {
  id: UUID;
  actionPlanId: UUID;
  decisionId: UUID;
  treatmentListingIds: UUID[];
  controlListingIds: UUID[];
  scopeKey?: string;
  primaryMetric: "MARGIN_PER_RUBLE";
  expectedEffect: { direction: "INCREASE"; minimumRelativeLift: number };
  measurementWindow: { startsAt: ISODateTime; endsAt: ISODateTime };
  status: ExperimentStatus;
  createdAt: ISODateTime;
}

export interface PromotionEconomicObservation {
  listingId: UUID;
  group: "TREATMENT" | "CONTROL";
  spendKopecks: MoneyKopecks;
  marginKopecks: MoneyKopecks;
  observedAt: ISODateTime;
}

export interface ExperimentEvaluation {
  experimentId: UUID;
  status: ExperimentStatus;
  confidence: ExperimentConfidence;
  treatmentMeanMarginPerRuble?: number;
  controlMeanMarginPerRuble?: number;
  relativeLift?: number;
  actualTreatmentRomI?: number;
  actualControlRomI?: number;
  pValue?: number;
  sampleSize: { treatment: number; control: number };
  evidence: string[];
  patternCandidate?: {
    status: "CORRELATION" | "HYPOTHESIS" | "VALIDATED" | "REJECTED";
    statement: string;
    effect: number;
    confidence: ExperimentConfidence;
    limitations: string[];
  };
}

function finiteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function mean(values: readonly number[]): number | undefined {
  return values.length === 0 ? undefined : values.reduce((a, b) => a + b, 0) / values.length;
}

function variance(values: readonly number[], average: number): number {
  if (values.length < 2) return 0;
  return values.reduce((sum, value) => sum + (value - average) ** 2, 0) / (values.length - 1);
}

function normalCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741, a4 = -1.453152027, a5 = 1.061405429;
  const erf = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-z * z);
  return 0.5 * (1 + sign * erf);
}

function twoSidedNormalPValue(z: number): number {
  return Math.min(1, 2 * (1 - normalCdf(Math.abs(z))));
}

function confidenceFor(treatment: readonly number[], control: readonly number[], pValue: number | undefined): ExperimentConfidence {
  const n = Math.min(treatment.length, control.length);
  if (n < 10 || pValue === undefined) return "INSUFFICIENT_DATA";
  if (n >= 30 && pValue <= 0.05) return "HIGH";
  if (n >= 15 && pValue <= 0.10) return "MEDIUM";
  return "LOW";
}

export interface BuildPromotionExperimentInput {
  actionPlanId: UUID;
  decisionId: UUID;
  treatmentListingIds: readonly UUID[];
  controlListingIds: readonly UUID[];
  scopeKey?: string;
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  createdAt: ISODateTime;
  minimumRelativeLift?: number;
}

export function buildPromotionExperiment(input: BuildPromotionExperimentInput): PromotionExperiment {
  if (input.treatmentListingIds.length === 0 || input.controlListingIds.length === 0) {
    throw new Error("Promotion experiment requires non-empty treatment and control groups");
  }
  if (input.endsAt <= input.startsAt) throw new Error("Experiment end must be after start");
  const minimumRelativeLift = input.minimumRelativeLift ?? 0.05;
  if (!Number.isFinite(minimumRelativeLift) || minimumRelativeLift <= 0) {
    throw new Error("minimumRelativeLift must be positive");
  }
  return {
    id: randomUUID(),
    actionPlanId: input.actionPlanId,
    decisionId: input.decisionId,
    treatmentListingIds: [...input.treatmentListingIds],
    controlListingIds: [...input.controlListingIds],
    scopeKey: input.scopeKey,
    primaryMetric: "MARGIN_PER_RUBLE",
    expectedEffect: { direction: "INCREASE", minimumRelativeLift },
    measurementWindow: { startsAt: input.startsAt, endsAt: input.endsAt },
    status: "PLANNED",
    createdAt: input.createdAt,
  };
}

export function evaluatePromotionExperiment(
  experiment: PromotionExperiment,
  observations: readonly PromotionEconomicObservation[],
  now: ISODateTime,
): ExperimentEvaluation {
  const treatmentIds = new Set(experiment.treatmentListingIds);
  const controlIds = new Set(experiment.controlListingIds);
  const treatmentByListing = new Map<UUID, { spendKopecks: number; marginKopecks: number }>();
  const controlByListing = new Map<UUID, { spendKopecks: number; marginKopecks: number }>();

  if (experiment.treatmentListingIds.some((id) => controlIds.has(id))) {
    throw new Error("Treatment and control groups must be disjoint");
  }

  for (const observation of observations) {
    if (observation.observedAt < experiment.measurementWindow.startsAt || observation.observedAt > experiment.measurementWindow.endsAt) {
      continue;
    }
    if (!finiteNonNegative(observation.spendKopecks) || !finiteNonNegative(observation.marginKopecks)) {
      continue;
    }
    const target = treatmentIds.has(observation.listingId)
      ? treatmentByListing
      : controlIds.has(observation.listingId)
        ? controlByListing
        : undefined;
    if (!target) continue;
    const current = target.get(observation.listingId) ?? { spendKopecks: 0, marginKopecks: 0 };
    current.spendKopecks += observation.spendKopecks;
    current.marginKopecks += observation.marginKopecks;
    target.set(observation.listingId, current);
  }

  const ratios = (values: Map<UUID, { spendKopecks: number; marginKopecks: number }>): number[] =>
    [...values.values()]
      .filter((value) => value.spendKopecks > 0)
      .map((value) => value.marginKopecks / value.spendKopecks);

  const treatment = ratios(treatmentByListing);
  const control = ratios(controlByListing);
  const sampleSize = { treatment: treatment.length, control: control.length };
  const treatmentMean = mean(treatment);
  const controlMean = mean(control);

  if (treatmentMean === undefined || controlMean === undefined || treatment.length < 10 || control.length < 10) {
    return {
      experimentId: experiment.id,
      status: "INSUFFICIENT_DATA",
      confidence: "INSUFFICIENT_DATA",
      treatmentMeanMarginPerRuble: treatmentMean,
      controlMeanMarginPerRuble: controlMean,
      sampleSize,
      evidence: ["Недостаточно независимых listing-наблюдений для статистической валидации"],
    };
  }

  const standardError = Math.sqrt(
    variance(treatment, treatmentMean) / treatment.length +
    variance(control, controlMean) / control.length,
  );
  const z = standardError > 0 ? (treatmentMean - controlMean) / standardError : 0;
  const pValue = standardError > 0 ? twoSidedNormalPValue(z) : treatmentMean === controlMean ? 1 : 0;
  const relativeLift = controlMean > 0 ? (treatmentMean - controlMean) / controlMean : undefined;
  const confidence = confidenceFor(treatment, control, pValue);
  const actualTreatmentRomI = treatmentMean - 1;
  const actualControlRomI = controlMean - 1;
  const windowExpired = now >= experiment.measurementWindow.endsAt;
  const positive = relativeLift !== undefined && relativeLift >= experiment.expectedEffect.minimumRelativeLift;
  const validated = windowExpired && positive && confidence === "HIGH";
  const rejected = windowExpired && !positive;
  const status: ExperimentStatus = validated ? "VALIDATED" : rejected ? "REJECTED" : windowExpired ? "COMPLETED" : "RUNNING";

  const evidence = [
    "Treatment mean margin/ruble=" + treatmentMean.toFixed(4) + "; control=" + controlMean.toFixed(4),
    "Relative lift=" + (relativeLift === undefined ? "unknown" : relativeLift.toFixed(4)),
    "p-value=" + pValue.toFixed(4),
    "Treatment ROMI=" + actualTreatmentRomI.toFixed(4) + "; control ROMI=" + actualControlRomI.toFixed(4),
    "Observations aggregated per listing over the measurement window",
  ];

  return {
    experimentId: experiment.id,
    status,
    confidence,
    treatmentMeanMarginPerRuble: treatmentMean,
    controlMeanMarginPerRuble: controlMean,
    relativeLift,
    actualTreatmentRomI,
    actualControlRomI,
    pValue,
    sampleSize,
    evidence,
    patternCandidate: windowExpired ? {
      status: validated ? "VALIDATED" : rejected ? "REJECTED" : "HYPOTHESIS",
      statement: "Увеличение промобюджета у выбранной группы связано с изменением маржи на вложенный рубль относительно контрольной группы",
      effect: relativeLift ?? 0,
      confidence,
      limitations: [
        "Статистический тест не доказывает причинность",
        "Нужен контроль сопоставимости групп и проверка внешних изменений",
        "Нельзя переносить результат на другие сегменты без отдельной валидации",
        "Единица независимого наблюдения — объявление за весь measurement window",
      ],
    } : undefined,
  };
}
