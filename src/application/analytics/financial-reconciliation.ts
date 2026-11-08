export type FinancialAuthorityStatus = "UNVERIFIED" | "VERIFIED";

export interface AccountingDealOutcome {
  sourceKey: string;
  sourceRecordId: string;
  dealId: string;
  occurredAt: string;
  revenueKopecks?: number;
  marginKopecks: number;
}

export interface CrmDealFinancialEvidence {
  dealId: string;
  occurredAt: string;
  revenueKopecks?: number;
  marginKopecks: number;
}

export type FinancialReconciliationRowStatus =
  | "MATCHED"
  | "MISSING_IN_ACCOUNTING"
  | "MISSING_IN_CRM"
  | "AMOUNT_MISMATCH"
  | "DEAL_DATE_MISMATCH"
  | "DUPLICATE_IDENTITY";

export interface FinancialReconciliationRow {
  dealId: string;
  status: FinancialReconciliationRowStatus;
  crmMarginKopecks?: number;
  accountingMarginKopecks?: number;
  crmRevenueKopecks?: number;
  accountingRevenueKopecks?: number;
}

export interface FinancialReconciliationReport {
  sourceKey: string;
  authorityStatus: FinancialAuthorityStatus;
  completeness: "INCOMPLETE" | "COMPLETE";
  status: "NOT_AUTHORIZED" | "INCOMPLETE" | "RECONCILED" | "DISCREPANCY";
  through?: string;
  comparisonPeriod?: { from: string; to: string };
  crmDealCount: number;
  accountingDealCount: number;
  matchedDealCount: number;
  missingInAccounting: number;
  missingInCrm: number;
  amountMismatches: number;
  dateMismatches: number;
  duplicateIdentityGroups: number;
  rows: FinancialReconciliationRow[];
}

/**
 * Compares normalized per-deal CRM outcomes with an independently supplied
 * accounting feed. A numerical match is not proof of source authority.
 */
export function reconcileDealFinancialOutcomes(input: {
  sourceKey: string;
  authorityStatus: FinancialAuthorityStatus;
  accountingCompleteThrough?: string;
  comparisonFrom?: string;
  requiredThrough: string;
  crmDeals: readonly CrmDealFinancialEvidence[];
  accountingDeals: readonly AccountingDealOutcome[];
}): FinancialReconciliationReport {
  const requiredThroughMs = Date.parse(input.requiredThrough);
  const watermarkMs = input.accountingCompleteThrough ? Date.parse(input.accountingCompleteThrough) : Number.NaN;
  if (!input.sourceKey.trim()) throw new Error("accounting sourceKey is required");
  if (input.comparisonFrom !== undefined) {
    const comparisonFromMs = Date.parse(input.comparisonFrom);
    if (!Number.isFinite(comparisonFromMs) || comparisonFromMs > requiredThroughMs) {
      throw new Error("comparisonFrom must be a valid timestamp no later than requiredThrough");
    }
  }
  if (!Number.isFinite(requiredThroughMs)) throw new Error("requiredThrough must be a valid timestamp");
  if (input.accountingCompleteThrough !== undefined && !Number.isFinite(watermarkMs)) {
    throw new Error("accountingCompleteThrough must be a valid timestamp");
  }

  const crmByDeal = new Map<string, CrmDealFinancialEvidence[]>();
  for (const deal of input.crmDeals) {
    if (!deal.dealId.trim() || !Number.isSafeInteger(deal.marginKopecks)
      || (deal.revenueKopecks !== undefined && (!Number.isSafeInteger(deal.revenueKopecks) || deal.revenueKopecks < 0))
      || !Number.isFinite(Date.parse(deal.occurredAt))) {
      throw new Error("CRM financial evidence contains an invalid deal record");
    }
    const rows = crmByDeal.get(deal.dealId) ?? [];
    rows.push(deal);
    crmByDeal.set(deal.dealId, rows);
  }

  const accountingByDeal = new Map<string, AccountingDealOutcome[]>();
  const sourceIds = new Set<string>();
  for (const deal of input.accountingDeals) {
    if (deal.sourceKey !== input.sourceKey || !deal.sourceRecordId.trim() || !deal.dealId.trim()
      || !Number.isSafeInteger(deal.marginKopecks)
      || (deal.revenueKopecks !== undefined && (!Number.isSafeInteger(deal.revenueKopecks) || deal.revenueKopecks < 0))
      || !Number.isFinite(Date.parse(deal.occurredAt))) {
      throw new Error("Accounting financial evidence contains an invalid or wrong-source deal record");
    }
    const sourceId = deal.sourceKey + ":" + deal.sourceRecordId;
    if (sourceIds.has(sourceId)) throw new Error("Accounting financial evidence contains duplicate sourceRecordId");
    sourceIds.add(sourceId);
    const rows = accountingByDeal.get(deal.dealId) ?? [];
    rows.push(deal);
    accountingByDeal.set(deal.dealId, rows);
  }

  const rows: FinancialReconciliationRow[] = [];
  const allDealIds = new Set([...crmByDeal.keys(), ...accountingByDeal.keys()]);
  for (const dealId of [...allDealIds].sort()) {
    const crm = crmByDeal.get(dealId) ?? [];
    const accounting = accountingByDeal.get(dealId) ?? [];
    if (crm.length > 1 || accounting.length > 1) {
      rows.push({ dealId, status: "DUPLICATE_IDENTITY" });
      continue;
    }
    if (crm.length === 0) {
      rows.push({ dealId, status: "MISSING_IN_CRM", accountingMarginKopecks: accounting[0]!.marginKopecks,
        ...(accounting[0]!.revenueKopecks === undefined ? {} : { accountingRevenueKopecks: accounting[0]!.revenueKopecks }) });
      continue;
    }
    if (accounting.length === 0) {
      rows.push({ dealId, status: "MISSING_IN_ACCOUNTING", crmMarginKopecks: crm[0]!.marginKopecks,
        ...(crm[0]!.revenueKopecks === undefined ? {} : { crmRevenueKopecks: crm[0]!.revenueKopecks }) });
      continue;
    }
    const c = crm[0]!;
    const a = accounting[0]!;
    const base = {
      dealId,
      crmMarginKopecks: c.marginKopecks,
      accountingMarginKopecks: a.marginKopecks,
      ...(c.revenueKopecks === undefined ? {} : { crmRevenueKopecks: c.revenueKopecks }),
      ...(a.revenueKopecks === undefined ? {} : { accountingRevenueKopecks: a.revenueKopecks }),
    };
    if (Date.parse(c.occurredAt) !== Date.parse(a.occurredAt)) {
      rows.push({ ...base, status: "DEAL_DATE_MISMATCH" });
    } else if (c.marginKopecks !== a.marginKopecks
      || (c.revenueKopecks !== undefined && a.revenueKopecks !== undefined && c.revenueKopecks !== a.revenueKopecks)
      || ((c.revenueKopecks === undefined) !== (a.revenueKopecks === undefined))) {
      rows.push({ ...base, status: "AMOUNT_MISMATCH" });
    } else {
      rows.push({ ...base, status: "MATCHED" });
    }
  }

  const duplicateIdentityGroups = rows.filter((row) => row.status === "DUPLICATE_IDENTITY").length;
  const missingInAccounting = rows.filter((row) => row.status === "MISSING_IN_ACCOUNTING").length;
  const missingInCrm = rows.filter((row) => row.status === "MISSING_IN_CRM").length;
  const amountMismatches = rows.filter((row) => row.status === "AMOUNT_MISMATCH").length;
  const dateMismatches = rows.filter((row) => row.status === "DEAL_DATE_MISMATCH").length;
  const matchedDealCount = rows.filter((row) => row.status === "MATCHED").length;
  const completeness = Number.isFinite(watermarkMs) && watermarkMs >= requiredThroughMs ? "COMPLETE" : "INCOMPLETE";
  const hasDiscrepancy = missingInAccounting + missingInCrm + amountMismatches + dateMismatches + duplicateIdentityGroups > 0;
  const status = input.authorityStatus !== "VERIFIED" ? "NOT_AUTHORIZED"
    : completeness !== "COMPLETE" ? "INCOMPLETE"
    : hasDiscrepancy ? "DISCREPANCY" : "RECONCILED";

  return {
    sourceKey: input.sourceKey,
    authorityStatus: input.authorityStatus,
    completeness,
    status,
    ...(input.accountingCompleteThrough ? { through: input.accountingCompleteThrough } : {}),\n    ...(input.comparisonFrom ? { comparisonPeriod: { from: input.comparisonFrom, to: input.requiredThrough } } : {}),
    crmDealCount: input.crmDeals.length,
    accountingDealCount: input.accountingDeals.length,
    matchedDealCount,
    missingInAccounting,
    missingInCrm,
    amountMismatches,
    dateMismatches,
    duplicateIdentityGroups,
    rows,
  };
}
