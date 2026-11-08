import type { ShadowProductionReport } from "./shadow-production-report.js";
import type { DecisionQualityScorecard } from "./decision-quality-scorecard.js";
import type { ShadowBudgetOpportunity } from "../promotion/shadow-opportunity-ranking.js";
import type { DataReconciliationReport, ListingDataReconciliation } from "../analytics/data-reconciliation.js";
import type { FinancialReconciliationReport } from "../analytics/financial-reconciliation.js";

export interface ManagementPriority {
  rank: number;
  kind: "STOP_LOSS" | "ECONOMIC_REVIEW" | "GROWTH" | "DATA_QUALITY" | "DECISION_PROCESS";
  listingId?: string;
  moneyKopecks?: number;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  action: string;
  reason: string;
  executable: false;
}

export interface ManagementIntelligenceReport {
  generatedAt: string;
  mode: "SHADOW";
  agencyEconomics?: ShadowProductionReport["agencyEconomics"];
  profitabilityRanking?: ShadowProductionReport["profitabilityRanking"];
  headline: {
    moneyAtRiskKopecks: number;
    provenLossKopecks: number;
    unprovenSpendKopecks: number;
    trustedPortfolioRomi?: number;
    dataReadinessScore: number;
  };
  priorities: ManagementPriority[];
  decisionQuality: DecisionQualityScorecard;
  blockers: string[];
  accountingReconciliation?: { status: "NO_SOURCE_CONFIGURED" | "NOT_AUTHORIZED" | "INCOMPLETE" | "DISCREPANCY" | "RECONCILED"; sources: Array<FinancialReconciliationReport & {sourceName:string}> };
  dataQuality?: {
    listings: number;
    economicsReady: number;
    observationOnly: number;
    blocked: number;
    ambiguousPropertyOnlyContacts: number;
    ambiguousPropertyOnlyFinancialOutcomes: number;
    ambiguousPropertyAttribution: Array<{propertyId:string;listingIds:string[];contactEvents:number;financialOutcomes:number}>;
    diagnostics: Array<{
      listingId: string;
      readiness: ListingDataReconciliation["readiness"];
      action: string;
      blockers: ListingDataReconciliation["blockers"];
    }>;
  };
}

function nextDataAction(listing: ListingDataReconciliation): string {
  const codes = new Set(listing.blockers.map((blocker) => blocker.code));
  if (codes.has("NO_AVITO_EVIDENCE")) return "Подключить или синхронизировать статистику Avito";
  if (codes.has("SPEND_COVERAGE_GAP")) return "Восстановить пропущенные данные о расходах Avito";
  if (codes.has("CONTACT_ID_MISSING")) return "Восстановить стабильные ID обращений в CRM";
  if (codes.has("DUPLICATE_LEAD_SOURCE_ID")) return "Устранить дубли CRM source ID и повторно импортировать историю обращений";
  if (codes.has("DUPLICATE_FINANCIAL_SOURCE_ID") || codes.has("DUPLICATE_FINANCIAL_DEAL_ID")) return "Устранить дубли финансовых записей и проверить уникальность deal ID";
  if (codes.has("FINANCIAL_LINK_INVALID")) return "Исправить ссылки сделок на исходные CRM CONTACT: проверить этап, personKey, объект и дату";
  if (codes.has("FINANCIAL_LINK_MISSING") || codes.has("FINANCIAL_LINK_UNKNOWN")) return "Связать финансовые результаты с исходными CRM-лидами";
  if (codes.has("LEAD_WATERMARK_MISSING")) return "Настроить подтверждение полноты выгрузки CRM-обращений";
  if (codes.has("FINANCIAL_WATERMARK_MISSING")) return "Настроить подтверждение полноты финансовой выгрузки";
  return "Дождаться созревания когорты и повторно проверить финансовую атрибуцию";
}

export function buildManagementIntelligenceReport(input: {
  shadow: ShadowProductionReport;
  decisionQuality: DecisionQualityScorecard;
  opportunities?: readonly ShadowBudgetOpportunity[];
  dataReconciliation?: DataReconciliationReport;
  accountingReconciliation?: Array<FinancialReconciliationReport & {sourceName:string}>;
}): ManagementIntelligenceReport {
  const priorities: Omit<ManagementPriority, "rank">[] = [];
  for (const leak of input.shadow.moneyLeaks) {
    const hasObservedEconomics = leak.romi !== undefined;
    const provenNegativeContribution = hasObservedEconomics && leak.romi! < 0;
    priorities.push({
      kind: provenNegativeContribution ? "STOP_LOSS" : hasObservedEconomics ? "ECONOMIC_REVIEW" : "DATA_QUALITY",
      listingId: leak.listingId,
      moneyKopecks: leak.spendKopecks,
      confidence: provenNegativeContribution ? "HIGH" : "LOW",
      action: provenNegativeContribution
        ? "Review spend reduction; require fresh marginal causal evidence before any cut"
        : hasObservedEconomics
          ? "Review break-even economics; do not infer marginal return from average ROMI"
          : "Resolve economic attribution before making spend decisions",
      reason: hasObservedEconomics
        ? `Observed cohort ROMI ${leak.romi!.toFixed(3)}; this is descriptive, not causal marginal evidence`
        : "Paid traffic exists but contribution margin is not fully attributed",
      executable: false,
    });
  }
  for (const opportunity of input.opportunities ?? []) {
    if (opportunity.evidence === "CAUSAL_VALIDATED") {
      priorities.push({
        kind: "GROWTH",
        listingId: opportunity.listingId,
        moneyKopecks: opportunity.expectedAdditionalMarginKopecks,
        confidence: "HIGH",
        action: "Review incremental budget opportunity",
        reason: `Fresh causal evidence; marginal ROMI ${opportunity.marginalRomI?.toFixed(3) ?? "unknown"}`,
        executable: false,
      });
    }
  }
  const reconciliation = input.dataReconciliation;
  if (reconciliation) {
    const ambiguousContacts = reconciliation.portfolio.ambiguousPropertyOnlyContacts ?? 0;
    const ambiguousFinancials = reconciliation.portfolio.ambiguousPropertyOnlyFinancialOutcomes ?? 0;
    if (ambiguousContacts > 0 || ambiguousFinancials > 0) {
      priorities.push({
        kind: "DATA_QUALITY",
        confidence: "HIGH",
        action: "Восстановить listingId в CRM для контактов и финансовых результатов по объектам с несколькими активными объявлениями",
        reason: `Неоднозначная привязка по propertyId: ${ambiguousContacts} контактов и ${ambiguousFinancials} финансовых результатов; они не распределяются между объявлениями`,
        executable: false,
      });
    }
    for (const listing of reconciliation.listings) {
      if (listing.blockers.length === 0) continue;
      priorities.push({
        kind: "DATA_QUALITY",
        listingId: listing.listingId,
        confidence: listing.readiness === "BLOCKED" ? "HIGH" : "MEDIUM",
        action: nextDataAction(listing),
        reason: `${listing.readiness}: ${listing.blockers.map((blocker) => blocker.code).join(", ")}`,
        executable: false,
      });
    }
  }
  const accountingReports=input.accountingReconciliation ?? [];
  for (const report of accountingReports) {
    if (report.status === "RECONCILED") continue;
    const action = report.status === "NOT_AUTHORIZED"
      ? "Проверить и документально подтвердить полномочия бухгалтерского источника"
      : report.status === "INCOMPLETE"
        ? "Довести бухгалтерскую выгрузку до требуемого watermark полноты"
        : "Разобрать расхождения бухгалтерии и CRM по конкретным сделкам";
    priorities.push({
      kind: "DATA_QUALITY",
      confidence: "HIGH",
      action,
      reason: `Бухгалтерский источник ${report.sourceName}: ${report.status}; совпало ${report.matchedDealCount} из ${report.crmDealCount} CRM-сделок, отсутствует в учёте ${report.missingInAccounting}, отсутствует в CRM ${report.missingInCrm}, расхождений сумм ${report.amountMismatches}, дат ${report.dateMismatches}`,
      executable: false,
    });
  }
  if (input.shadow.dataReadiness.grade !== "READY") {
    priorities.push({
      kind: "DATA_QUALITY",
      confidence: input.shadow.dataReadiness.grade === "PARTIAL" ? "MEDIUM" : "HIGH",
      action: "Improve attribution and economic evidence coverage",
      reason: `Data readiness ${input.shadow.dataReadiness.score}/100`,
      executable: false,
    });
  }
  if (input.decisionQuality.total > 0 && input.decisionQuality.evaluated === 0) {
    priorities.push({
      kind: "DECISION_PROCESS",
      confidence: "MEDIUM",
      action: "Close recommendation measurement loops",
      reason: "Recommendations exist but none has completed evaluation",
      executable: false,
    });
  }
  const kindWeight = { STOP_LOSS: 5, GROWTH: 4, ECONOMIC_REVIEW: 3, DATA_QUALITY: 2, DECISION_PROCESS: 1 };
  const confidenceWeight = { HIGH: 3, MEDIUM: 2, LOW: 1 };
  priorities.sort((a, b) => kindWeight[b.kind] - kindWeight[a.kind]
    || confidenceWeight[b.confidence] - confidenceWeight[a.confidence]
    || (b.moneyKopecks ?? 0) - (a.moneyKopecks ?? 0));

  return {
    generatedAt: input.shadow.generatedAt,
    mode: "SHADOW",
    agencyEconomics: input.shadow.agencyEconomics,
    profitabilityRanking: input.shadow.profitabilityRanking,
    headline: {
      moneyAtRiskKopecks: input.shadow.managementSummary.moneyAtRiskKopecks,
      provenLossKopecks: input.shadow.managementSummary.provenLossKopecks,
      unprovenSpendKopecks: input.shadow.managementSummary.unprovenSpendKopecks,
      ...(input.shadow.economics.portfolioRomi !== undefined
        ? { trustedPortfolioRomi: input.shadow.economics.portfolioRomi } : {}),
      dataReadinessScore: input.shadow.dataReadiness.score,
    },
    priorities: priorities.slice(0, 20).map((priority, index) => ({ ...priority, rank: index + 1 })),
    decisionQuality: input.decisionQuality,
    blockers: [...input.shadow.blockers],
    ...(input.accountingReconciliation ? { accountingReconciliation: {
      status: input.accountingReconciliation.length === 0 ? "NO_SOURCE_CONFIGURED" as const
        : input.accountingReconciliation.every((report) => report.status === "RECONCILED") ? "RECONCILED" as const
        : input.accountingReconciliation.some((report) => report.status === "DISCREPANCY") ? "DISCREPANCY" as const
        : input.accountingReconciliation.some((report) => report.status === "INCOMPLETE") ? "INCOMPLETE" as const : "NOT_AUTHORIZED" as const,
      sources: input.accountingReconciliation,
    } } : {}),
    ...(reconciliation ? {
      dataQuality: {
        listings: reconciliation.portfolio.listings,
        economicsReady: reconciliation.listings.filter((listing) => listing.readiness === "ECONOMICS_READY").length,
        observationOnly: reconciliation.portfolio.listingsObservationOnly,
        blocked: reconciliation.portfolio.listingsBlocked,
        ambiguousPropertyOnlyContacts: reconciliation.portfolio.ambiguousPropertyOnlyContacts ?? 0,
        ambiguousPropertyOnlyFinancialOutcomes: reconciliation.portfolio.ambiguousPropertyOnlyFinancialOutcomes ?? 0,
        ambiguousPropertyAttribution: reconciliation.portfolio.ambiguousPropertyAttribution ?? [],
        diagnostics: reconciliation.listings
          .filter((listing) => listing.blockers.length > 0)
          .slice(0, 50)
          .map((listing) => ({
            listingId: listing.listingId,
            readiness: listing.readiness,
            action: nextDataAction(listing),
            blockers: listing.blockers,
          })),
      },
    } : {}),
  };
}
