import type { PromotionSpendReconciliationReport } from "./promotion-spend-reconciliation.js";

export type PromotionBudgetForecastStatus =
  | "INSUFFICIENT_DATA"
  | "WITHIN_CAP"
  | "AT_RISK"
  | "OVER_CAP";

export interface PromotionBudgetForecast {
  generatedAt: string;
  status: PromotionBudgetForecastStatus;
  basis?: {
    from: string;
    to: string;
    observedDays: number;
    avitoSpendKopecks?: number;
    reconciliationStatus: PromotionSpendReconciliationReport["status"];
  };
  monthlyCapKopecks?: number;
  projectedMonthlySpendKopecks?: number;
  projectedCapUtilization?: number;
  projectedOverCapKopecks?: number;
  limitations: string[];
}

/**
 * A conservative monthly run-rate projection, not an estimate of month-to-date
 * actuals. Requires a fresh, complete exact-window Avito Stats comparison with
 * at least seven days of evidence. Agent-ledger mismatch is reported as a
 * caveat because Avito Stats, not the agent ledger, is the platform-spend source.
 */
export function buildPromotionBudgetForecast(input: {
  generatedAt: string;
  reconciliation?: PromotionSpendReconciliationReport | null;
  monthlyCapKopecks?: number;
  atRiskUtilization?: number;
}): PromotionBudgetForecast {
  const generatedMs = Date.parse(input.generatedAt);
  if (!Number.isFinite(generatedMs)) throw new Error("Invalid promotion forecast timestamp");
  const atRisk = input.atRiskUtilization ?? 0.85;
  if (!Number.isFinite(atRisk) || atRisk <= 0 || atRisk >= 1) throw new Error("Invalid promotion forecast risk threshold");
  if (input.monthlyCapKopecks !== undefined
    && (!Number.isSafeInteger(input.monthlyCapKopecks) || input.monthlyCapKopecks < 0)) {
    throw new Error("Invalid monthly promotion cap");
  }

  const report = input.reconciliation;
  const limitations: string[] = [];
  const fallback = (basis?: PromotionBudgetForecast["basis"]): PromotionBudgetForecast => ({
    generatedAt: input.generatedAt,
    status: "INSUFFICIENT_DATA",
    ...(basis ? { basis } : {}),
    ...(input.monthlyCapKopecks !== undefined ? { monthlyCapKopecks: input.monthlyCapKopecks } : {}),
    limitations,
  });
  if (!report) {
    limitations.push("promotion_spend_reconciliation_unavailable");
    return fallback();
  }
  const fromMs = Date.parse(report.comparisonPeriod.from);
  const toMs = Date.parse(report.comparisonPeriod.to);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || fromMs >= toMs || toMs > generatedMs) {
    throw new Error("Invalid promotion forecast evidence window");
  }
  const observedDays = (toMs - fromMs) / 86_400_000;
  if (report.avitoPromoSpendKopecks !== undefined
    && (!Number.isSafeInteger(report.avitoPromoSpendKopecks) || report.avitoPromoSpendKopecks < 0)) {
    throw new Error("Invalid Avito promotion spend in forecast evidence");
  }
  const basis = {
    from: report.comparisonPeriod.from,
    to: report.comparisonPeriod.to,
    observedDays,
    ...(report.avitoPromoSpendKopecks !== undefined ? {avitoSpendKopecks: report.avitoPromoSpendKopecks} : {}),
    reconciliationStatus: report.status,
  };
  if (!report.scopeComplete || report.avitoPromoSpendKopecks === undefined) {
    limitations.push("exact_window_avito_spend_scope_incomplete");
    return fallback(basis);
  }
  if (report.status !== "RECONCILED") {
    limitations.push("agent_ledger_differs_or_is_not_authorized; forecast_uses_avito_stats_only");
  }
  if (observedDays < 7) {
    limitations.push("less_than_seven_days_of_spend_evidence");
    return fallback(basis);
  }
  if (generatedMs - toMs > 36 * 60 * 60 * 1000) {
    limitations.push("spend_evidence_is_stale");
    return fallback(basis);
  }
  if (input.monthlyCapKopecks === undefined) {
    limitations.push("monthly_cap_not_configured");
    return fallback(basis);
  }
  if (input.monthlyCapKopecks === 0) {
    return {
      generatedAt: input.generatedAt,
      status: report.avitoPromoSpendKopecks > 0 ? "OVER_CAP" : "WITHIN_CAP",
      basis,
      monthlyCapKopecks: 0,
      projectedMonthlySpendKopecks: Math.ceil(report.avitoPromoSpendKopecks / observedDays
        * new Date(Date.UTC(new Date(generatedMs).getUTCFullYear(), new Date(generatedMs).getUTCMonth() + 1, 0)).getUTCDate()),
      projectedOverCapKopecks: Math.ceil(report.avitoPromoSpendKopecks / observedDays
        * new Date(Date.UTC(new Date(generatedMs).getUTCFullYear(), new Date(generatedMs).getUTCMonth() + 1, 0)).getUTCDate()),
      limitations: ["zero_monthly_cap_means_no_spend_authorized"],
    };
  }

  const date = new Date(generatedMs);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const dailyRunRate = report.avitoPromoSpendKopecks / observedDays;
  const projected = Math.ceil(dailyRunRate * daysInMonth);
  const utilization = projected / input.monthlyCapKopecks;
  const status: PromotionBudgetForecastStatus = utilization > 1 ? "OVER_CAP"
    : utilization >= atRisk ? "AT_RISK" : "WITHIN_CAP";
  limitations.push("run_rate_projection_not_month_to_date_actual");
  limitations.push("assumes_recent_daily_spend_rate_remains_constant");
  return {
    generatedAt: input.generatedAt,
    status,
    basis,
    monthlyCapKopecks: input.monthlyCapKopecks,
    projectedMonthlySpendKopecks: projected,
    projectedCapUtilization: utilization,
    projectedOverCapKopecks: Math.max(0, projected - input.monthlyCapKopecks),
    limitations,
  };
}
