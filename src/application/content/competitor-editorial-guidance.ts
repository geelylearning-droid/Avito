import type { MarketContentReport } from "../competitive-intelligence/market-content-patterns.js";

export type CompetitorEditorialGuidanceStatus =
  | "MATCHED_EVIDENCE"
  | "INSUFFICIENT_DATA"
  | "NO_COMPARABLE_COHORT"
  | "NO_ACTIONABLE_SIGNAL";

export interface CompetitorEditorialGuidanceItem {
  code: "ADD_CONCRETE_PROOF" | "GROUND_BUYER_VALUE" | "CLARIFY_NEXT_STEP";
  direction: string;
  observation: string;
  listings: number;
  denominator: number;
  prevalence: number;
  observationClass: "FREQUENCY_ONLY";
  evidenceClass: "EDITORIAL_HYPOTHESIS";
  effectiveness: "NOT_MEASURED";
  guardrail: string;
}

export interface CompetitorEditorialGuidance {
  status: CompetitorEditorialGuidanceStatus;
  matchedCohort: MarketContentReport["cohortDimensions"] | null;
  assessedListings: number;
  items: CompetitorEditorialGuidanceItem[];
  limitation: string;
}

export interface CompetitorCohortTarget {
  city: string;
  district?: string;
  propertyType: string;
  rooms: number;
  areaSqm?: number;
  priceRub?: number;
  searchQuery?: string;
}

function normalize(value: string | undefined): string {
  return (value ?? "").trim().toLocaleLowerCase("ru").replace(/ё/g, "е").replace(/\s+/g, " ");
}

function areaBand(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return "unknown";
  return value < 35 ? "under-35" : value < 50 ? "35-49" : value < 70 ? "50-69" : value < 90 ? "70-89" : "90-plus";
}

function pricePerSqmBand(areaSqm: number | undefined, priceRub: number | undefined): string {
  if (areaSqm === undefined || priceRub === undefined || !Number.isFinite(areaSqm) ||
      !Number.isFinite(priceRub) || areaSqm <= 0 || priceRub <= 0) return "unknown";
  const value = priceRub / areaSqm;
  return value < 150000 ? "under-150k" : value < 250000 ? "150-249k" : value < 400000 ? "250-399k" : "400k-plus";
}

function share(count: number, total: number): number {
  return total > 0 ? count / total : 0;
}

function item(
  code: CompetitorEditorialGuidanceItem["code"],
  direction: string,
  count: number,
  total: number,
  observation: string,
  guardrail: string,
): CompetitorEditorialGuidanceItem {
  return {
    code, direction, listings: count, denominator: total, prevalence: share(count, total),
    observation, observationClass: "FREQUENCY_ONLY", evidenceClass: "EDITORIAL_HYPOTHESIS",
    effectiveness: "NOT_MEASURED", guardrail,
  };
}

/**
 * Converts only a fully matched, sufficiently large competitor text cohort into
 * optional editorial hypotheses. It never imports competitor claims or wording.
 */
export function buildCompetitorEditorialGuidance(
  reports: readonly MarketContentReport[],
  target: CompetitorCohortTarget,
): CompetitorEditorialGuidance {
  const targetDimensions = {
    city: normalize(target.city),
    propertyType: normalize(target.propertyType),
    rooms: target.rooms,
    district: normalize(target.district) || "unknown",
    areaBand: areaBand(target.areaSqm),
    pricePerSqmBand: pricePerSqmBand(target.areaSqm, target.priceRub),
    searchQuery: normalize(target.searchQuery) || "unknown",
  };
  if (!targetDimensions.city || !Number.isInteger(target.rooms) || target.rooms < 0) {
    return {
      status: "NO_COMPARABLE_COHORT", matchedCohort: null, assessedListings: 0, items: [],
      limitation: "Для сопоставления нужны подтверждённые город и комнатность объекта. Конкурентные гипотезы не переданы генератору.",
    };
  }

  const matches = reports.filter((report) => {
    const d = report.cohortDimensions;
    return d.city === targetDimensions.city &&
      d.propertyType === targetDimensions.propertyType &&
      d.rooms === targetDimensions.rooms &&
      d.district === targetDimensions.district &&
      d.areaBand === targetDimensions.areaBand &&
      d.pricePerSqmBand === targetDimensions.pricePerSqmBand &&
      d.searchQuery === targetDimensions.searchQuery;
  });
  if (matches.length !== 1) {
    return {
      status: "NO_COMPARABLE_COHORT", matchedCohort: null, assessedListings: 0, items: [],
      limitation: matches.length > 1
        ? "Найдено несколько одинаково размеченных когорт; неоднозначные данные не переданы генератору."
        : "Нет когорты с точным совпадением города, типа, комнатности, района, диапазона площади, цены за м² и поискового запроса. Система не ослабляет критерии сопоставления автоматически.",
    };
  }

  const report = matches[0]!;
  const quality = report.descriptionQuality;
  const total = quality.assessedListings;
  const sufficient = report.evidence === "REPEATED_OBSERVATION" &&
    quality.evidence === "REPEATED_OBSERVATION" &&
    report.observationPeriod.aligned &&
    total >= 20 &&
    report.descriptionAvailableListings >= 20;
  if (!sufficient) {
    return {
      status: "INSUFFICIENT_DATA", matchedCohort: report.cohortDimensions, assessedListings: total, items: [],
      limitation: "Сопоставимая когорта найдена, но объём или период наблюдений не позволяет формировать редакционные гипотезы. Для генератора переданы только ограничения, не рекомендации.",
    };
  }

  const items: CompetitorEditorialGuidanceItem[] = [];
  const majority = Math.ceil(total * 0.5);
  const meaningful = Math.ceil(total * 0.4);

  if (quality.specificity.low >= majority) {
    items.push(item(
      "ADD_CONCRETE_PROOF",
      "Начать описание с наиболее важной подтверждённой характеристики объекта и заменить общие оценки конкретными параметрами там, где это помогает покупателю.",
      quality.specificity.low, total,
      "Низкая конкретика обнаружена в " + quality.specificity.low + " из " + total + " описаний сопоставимой когорты.",
      "Использовать только факты объекта с проверенным происхождением. Не считать слабую конкретику конкурентов доказательством того, что конкретное описание повысит конверсию.",
    ));
  }
  if (quality.argumentation.benefitWithoutConcreteAnchor >= meaningful) {
    items.push(item(
      "GROUND_BUYER_VALUE",
      "Если есть подходящий подтверждённый факт, объяснить его практическую ценность для выбранного покупателя; не добавлять обещание без фактической опоры.",
      quality.argumentation.benefitWithoutConcreteAnchor, total,
      "Польза без конкретной опоры обнаружена в " + quality.argumentation.benefitWithoutConcreteAnchor + " из " + total + " описаний.",
      "Связь характеристики и пользы должна быть разумной и проверяемой. Не переносить заявления конкурентов и не обещать доходность, удобство или пригодность без оснований.",
    ));
  }
  const vagueCta = quality.cta.generic + quality.cta.missing;
  if (vagueCta >= majority) {
    items.push(item(
      "CLARIFY_NEXT_STEP",
      "Проверить один ясный и ненавязчивый следующий шаг в конце описания: задать вопрос или договориться о просмотре.",
      vagueCta, total,
      "Общий или не обнаруженный CTA отмечен в " + vagueCta + " из " + total + " описаний.",
      "Не обещать несуществующие презентации, видео, планировки, срочность или доступность просмотра. Один CTA — редакционная гипотеза, не доказательство роста обращений.",
    ));
  }

  return {
    status: items.length ? "MATCHED_EVIDENCE" : "NO_ACTIONABLE_SIGNAL",
    matchedCohort: report.cohortDimensions,
    assessedListings: total,
    items,
    limitation: "Наблюдения описывают только тексты конкурентов в сопоставимой когорте. Частота не доказывает эффективность. Гипотезы необязательны и применяются только при соответствии подтверждённым фактам объекта; CTR, конверсия и ROMI не измерялись.",
  };
}
