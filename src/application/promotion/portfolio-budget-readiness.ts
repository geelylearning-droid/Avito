import type { ListingEconomicSnapshot } from "../analytics/economic-snapshot.js";

export type PortfolioBudgetReadinessStatus =
  | "POSITIVE_FULL_ROMI"
  | "NON_POSITIVE_FULL_ROMI"
  | "FINANCIAL_EVIDENCE_INCOMPLETE";

export interface PortfolioBudgetReadinessItem {
  listingId: string;
  status: PortfolioBudgetReadinessStatus;
  romi: number | null;
  spendRub: number | null;
  marginRub: number | null;
  deals: number | null;
  qualifiedLeads: number | null;
  contacts: number | null;
  reason: string;
}

export interface PortfolioBudgetReadiness {
  evaluatedListings: number;
  positiveFullRomi: number;
  nonPositiveFullRomi: number;
  incompleteFinancialEvidence: number;
  historicalLeaders: PortfolioBudgetReadinessItem[];
  items: PortfolioBudgetReadinessItem[];
  allocationStatus: "BLOCKED_WITHOUT_CAUSAL_DOSE_EVIDENCE";
  executable: false;
  explanation: string;
}

/**
 * Summarizes historical portfolio economics without pretending average ROMI
 * predicts marginal return. A positive listing is only eligible for a controlled
 * incremental-dose experiment; actual budget allocation still requires a fresh,
 * exact-scope validated causal dose-response curve.
 */
export function buildPortfolioBudgetReadiness(
  listings: readonly ListingEconomicSnapshot[],
): PortfolioBudgetReadiness {
  const items = listings.map((listing): PortfolioBudgetReadinessItem => {
    const economics = listing.unitEconomics;
    const full = economics.status === "FULL_ROMI" && typeof economics.romi === "number";
    const positive = full && economics.romi! > 0;
    return {
      listingId: listing.listingId,
      status: positive ? "POSITIVE_FULL_ROMI" : full ? "NON_POSITIVE_FULL_ROMI" : "FINANCIAL_EVIDENCE_INCOMPLETE",
      romi: full ? economics.romi! : null,
      spendRub: economics.spendKopecks === undefined ? null : economics.spendKopecks / 100,
      marginRub: economics.marginKopecks === undefined ? null : economics.marginKopecks / 100,
      deals: economics.deals ?? null,
      qualifiedLeads: economics.qualifiedLeads ?? null,
      contacts: economics.contacts ?? null,
      reason: positive
        ? "Историческая когорта имеет положительный подтверждённый ROMI. Это основание рассмотреть контролируемый тест прироста бюджета, но не прогноз маржинальной окупаемости."
        : full
          ? "Зрелая финансовая когорта подтверждена, но исторический ROMI не положительный. Дополнительное финансирование не рекомендовано без пересмотра экономики."
          : "Полный ROMI не подтверждён: финансовые данные, атрибуция, полнота CRM или зрелость когорты недостаточны.",
    };
  });
  const historicalLeaders = items
    .filter((item) => item.status === "POSITIVE_FULL_ROMI")
    .sort((a, b) => (b.romi ?? -Infinity) - (a.romi ?? -Infinity))
    .slice(0, 5);
  return {
    evaluatedListings: items.length,
    positiveFullRomi: items.filter((x) => x.status === "POSITIVE_FULL_ROMI").length,
    nonPositiveFullRomi: items.filter((x) => x.status === "NON_POSITIVE_FULL_ROMI").length,
    incompleteFinancialEvidence: items.filter((x) => x.status === "FINANCIAL_EVIDENCE_INCOMPLETE").length,
    historicalLeaders,
    items,
    allocationStatus: "BLOCKED_WITHOUT_CAUSAL_DOSE_EVIDENCE",
    executable: false,
    explanation: "Рейтинг отражает историческую среднюю экономику объявлений, а не предельную отдачу следующего рубля. Перераспределение возможно только при наличии свежей валидированной причинной dose-response кривой для точной когорты. Автоматические изменения бюджета отключены.",
  };
}
