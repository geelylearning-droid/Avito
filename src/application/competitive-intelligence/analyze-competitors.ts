export type CompetitorObservation = {
  id: string;
  observedAt: string;
  city: string | null;
  district: string | null;
  propertyType: string | null;
  rooms: number | null;
  areaSqm: number | null;
  priceRub: number | null;
  title: string | null;
  description: string | null;
  photoCount: number | null;
  searchQuery: string | null;
  searchPosition: number | null;
  views: number | null;
  contacts: number | null;
  metricsObserved: boolean;
};

export type CompetitorAssessment = {
  id: string;
  visibility: "strong" | "weak" | "unknown";
  popularity: "strong" | "weak" | "unknown";
  conversionRate: number | null;
  conversionLabel: "observed" | "not_available";
  contentSignals: string[];
  caveats: string[];
};

export type CompetitiveInsight = {
  segment: string;
  sampleSize: number;
  assessed: CompetitorAssessment[];
  recommendations: string[];
  confidence: "low" | "moderate";
  limitations: string[];
};

const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

function contentSignals(item: CompetitorObservation): string[] {
  const signals: string[] = [];
  const titleLength = item.title?.trim().length ?? 0;
  const descriptionLength = item.description?.trim().length ?? 0;
  if (titleLength >= 35 && titleLength <= 75) signals.push("информативный заголовок умеренной длины");
  if (descriptionLength >= 500) signals.push("подробное описание");
  if (item.photoCount !== null && item.photoCount >= 8) signals.push("развёрнутый фотонабор");
  if (item.title && /\b(метро|ипотек|ремонт|собственник|ключ)\b/i.test(item.title)) {
    signals.push("в заголовке есть конкретная характеристика объекта");
  }
  if (!titleLength) signals.push("заголовок не получен");
  if (item.photoCount === null) signals.push("количество фото неизвестно");
  return signals;
}

function compatibleSegment(items: CompetitorObservation[]): CompetitorObservation[] {
  const valid = items.filter(x => x.city && x.propertyType && x.rooms !== null);
  if (!valid.length) return [];
  const anchor = valid[0];
  if (!anchor) return [];
  return valid.filter(x =>
    x.city?.toLocaleLowerCase() === anchor.city?.toLocaleLowerCase() &&
    x.propertyType === anchor.propertyType &&
    x.rooms === anchor.rooms &&
    (anchor.areaSqm === null || x.areaSqm === null || Math.abs(x.areaSqm - anchor.areaSqm) / anchor.areaSqm <= 0.2) &&
    (anchor.priceRub === null || x.priceRub === null || !anchor.areaSqm || !x.areaSqm ||
      Math.abs((x.priceRub / x.areaSqm) - (anchor.priceRub / anchor.areaSqm)) / (anchor.priceRub / anchor.areaSqm) <= 0.2)
  );
}

/**
 * Produces market observations, not causal claims. A low position is weak
 * observed visibility for the supplied query, never proof of low demand.
 */
export function analyzeCompetitors(items: CompetitorObservation[]): CompetitiveInsight {
  const cohort = compatibleSegment(items);
  const positions = cohort.map(x => x.searchPosition).filter((x): x is number => x !== null);
  const views = cohort.map(x => x.metricsObserved ? x.views : null).filter((x): x is number => x !== null);
  const medianPosition = median(positions);
  const medianViews = median(views);
  const assessed = cohort.map(item => {
    const conversionRate = item.metricsObserved && item.views !== null && item.views > 0 && item.contacts !== null
      ? item.contacts / item.views : null;
    const caveats: string[] = [];
    if (item.searchPosition === null) caveats.push("позиция не наблюдалась");
    if (!item.metricsObserved || item.views === null) caveats.push("просмотры конкурента недоступны");
    if (conversionRate === null) caveats.push("конверсия в контакт не рассчитывается");
    caveats.push("условия продвижения и возраст объявления могут отличаться");
    return {
      id: item.id,
      visibility: item.searchPosition === null || medianPosition === null ? "unknown" as const :
        item.searchPosition <= medianPosition ? "strong" as const : "weak" as const,
      popularity: item.metricsObserved && item.views !== null && medianViews !== null
        ? item.views >= medianViews ? "strong" as const : "weak" as const : "unknown" as const,
      conversionRate,
      conversionLabel: conversionRate === null ? "not_available" as const : "observed" as const,
      contentSignals: contentSignals(item),
      caveats
    };
  });

  const recommendations: string[] = [];
  if (positions.length >= 3) recommendations.push("Повторяйте замеры позиции по одному и тому же поисковому запросу и в сопоставимое время; единичный снимок не показывает устойчивость видимости.");
  if (cohort.some(x => x.title) && cohort.length >= 3) recommendations.push("Сопоставьте структуру заголовков и конкретные характеристики объектов в этой группе; проверяйте новые формулировки на собственных объявлениях.");
  if (cohort.some(x => x.photoCount !== null) && cohort.length >= 3) recommendations.push("Сравните фотонаборы внутри сегмента, но не считайте число фотографий доказательством роста контактов.");
  if (cohort.some(x => x.views !== null && x.contacts !== null && x.metricsObserved)) recommendations.push("Используйте конверсию конкурента только для наблюдений с подтверждёнными просмотрами и контактами за согласованный период.");
  if (!recommendations.length) recommendations.push("Соберите больше повторных наблюдений в одном сегменте: сейчас данных недостаточно для устойчивых рыночных рекомендаций.");

  const anchor = cohort[0];
  const segment = anchor ? [anchor.city, anchor.propertyType, anchor.rooms === null ? null : `${anchor.rooms} комн.`].filter(Boolean).join(" · ") : "сегмент не определён";
  const limitations: string[] = [];
  if (cohort.length < 3) limitations.push("Меньше трёх сопоставимых объявлений: выводы предварительные.");
  if (positions.length < 3) limitations.push("Недостаточно наблюдений позиции для сравнения видимости.");
  if (views.length < 3) limitations.push("Недостаточно подтверждённых данных о просмотрах для сравнения популярности.");
  limitations.push("Позиция в выдаче, просмотры и конверсия — разные показатели; не подменять один другим.");
  limitations.push("Без данных о продвижении, возрасте объявления и периоде экспозиции различия не доказывают влияние контента.");
  return {
    segment,
    sampleSize: cohort.length,
    assessed,
    recommendations,
    confidence: cohort.length >= 5 && positions.length >= 3 ? "moderate" : "low",
    limitations
  };
}


export type CompetitorCohortReport = {
  key: string;
  insight: CompetitiveInsight;
};

/**
 * Splits the portfolio into basic like-for-like segments before applying
 * the stricter area/price-per-sqm matching in analyzeCompetitors.
 */
export function analyzeCompetitorCohorts(items: CompetitorObservation[]): CompetitorCohortReport[] {
  const groups = new Map<string, CompetitorObservation[]>();
  for (const item of items) {
    if (!item.city || !item.propertyType || item.rooms === null) continue;
    const key = [
      item.city.trim().toLocaleLowerCase(),
      item.propertyType,
      item.rooms
    ].join("|");
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }

  return [...groups.entries()]
    .map(([key, group]) => ({ key, insight: analyzeCompetitors(group) }))
    .sort((a, b) => b.insight.sampleSize - a.insight.sampleSize || a.insight.segment.localeCompare(b.insight.segment, "ru"));
}
