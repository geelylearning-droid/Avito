export type PromotionSpendLedgerEntryType = "RESERVED" | "COMMITTED" | "RELEASED" | "REFUNDED";

export interface PromotionSpendLedgerEntry {
  actionPlanId: string;
  entryType: PromotionSpendLedgerEntryType;
  amountKopecks: number;
  occurredAt: string;
}

export interface AvitoPromotionSpendRow {
  listingId: string;
  promoSpendKopecks: number | null;
  windowFrom: string;
  windowTo: string;
}

export type PromotionSpendReconciliationStatus = "NOT_AUTHORIZED" | "INCOMPLETE" | "RECONCILED" | "DISCREPANCY";

export interface PromotionSpendReconciliationReport {
  status: PromotionSpendReconciliationStatus;
  comparisonPeriod: { from: string; to: string };
  scopeComplete: boolean;
  avitoListingCount: number;
  listingsWithSpend: number;
  listingsMissingSpend: number;
  avitoPromoSpendKopecks?: number;
  agentCommittedSpendKopecks: number;
  agentRefundsKopecks: number;
  agentNetCommittedSpendKopecks: number;
  outstandingReservationsKopecks: number;
  unmatchedAvitoSpendKopecks?: number;
  ledgerExcessKopecks?: number;
  caveats: string[];
}

/**
 * Compares exact-window Avito promotion spend with agent-recorded ledger activity.
 * The difference is deliberately called "unmatched", not "manual spend": it may
 * also represent scope, timing, or integration gaps. Account completeness must
 * be asserted by an authoritative inventory/scope check, never inferred here.
 */
export function reconcilePromotionSpend(input: {
  comparisonFrom: string;
  comparisonTo: string;
  generatedAt: string;
  avitoScopeComplete: boolean;
  avitoRows: readonly AvitoPromotionSpendRow[];
  ledgerEntries: readonly PromotionSpendLedgerEntry[];
  ledgerAuthorityVerified: boolean;
}): PromotionSpendReconciliationReport {
  const fromMs = Date.parse(input.comparisonFrom);
  const toMs = Date.parse(input.comparisonTo);
  const generatedMs = Date.parse(input.generatedAt);
  if (![fromMs, toMs, generatedMs].every(Number.isFinite) || fromMs >= toMs || generatedMs < toMs) {
    throw new Error("Invalid promotion spend reconciliation period");
  }

  const listingIds = new Set<string>();
  let avitoTotal = 0;
  let listingsWithSpend = 0;
  let listingsMissingSpend = 0;
  for (const row of input.avitoRows) {
    if (!row.listingId.trim() || listingIds.has(row.listingId)) throw new Error("Duplicate or invalid Avito listing in spend evidence");
    listingIds.add(row.listingId);
    if (row.windowFrom !== input.comparisonFrom || row.windowTo !== input.comparisonTo) {
      throw new Error("Avito promotion spend must use the exact comparison window");
    }
    if (row.promoSpendKopecks === null) {
      listingsMissingSpend += 1;
      continue;
    }
    if (!Number.isSafeInteger(row.promoSpendKopecks) || row.promoSpendKopecks < 0) {
      throw new Error("Invalid Avito promotion spend amount");
    }
    listingsWithSpend += 1;
    avitoTotal += row.promoSpendKopecks;
    if (!Number.isSafeInteger(avitoTotal)) throw new Error("Avito promotion spend total exceeds safe integer range");
  }

  const plans = new Map<string, { reserved: number; committed: number; refunded: number; released: number; counts: Record<PromotionSpendLedgerEntryType, number> }>();
  for (const entry of input.ledgerEntries) {
    if (!entry.actionPlanId.trim() || !Number.isSafeInteger(entry.amountKopecks) || entry.amountKopecks <= 0
      || !Number.isFinite(Date.parse(entry.occurredAt))) {
      throw new Error("Invalid promotion financial ledger entry");
    }
    const occurredAt = Date.parse(entry.occurredAt);
    if (occurredAt < fromMs || occurredAt >= toMs) continue;
    const plan = plans.get(entry.actionPlanId) ?? {
      reserved: 0, committed: 0, refunded: 0, released: 0,
      counts: { RESERVED: 0, COMMITTED: 0, RELEASED: 0, REFUNDED: 0 },
    };
    plan[entry.entryType === "RESERVED" ? "reserved" : entry.entryType === "COMMITTED" ? "committed"
      : entry.entryType === "REFUNDED" ? "refunded" : "released"] += entry.amountKopecks;
    plan.counts[entry.entryType] += 1;
    plans.set(entry.actionPlanId, plan);
  }

  let committed = 0;
  let refunded = 0;
  let reserved = 0;
  for (const plan of plans.values()) {
    if (plan.counts.COMMITTED > 1 || plan.counts.RESERVED > 1 || plan.counts.RELEASED > 1
      || plan.refunded > plan.committed || (plan.committed > 0 && plan.released > 0)
      || (plan.committed > 0 && plan.reserved > 0 && plan.committed !== plan.reserved)
      || (plan.released > 0 && plan.reserved > 0 && plan.released !== plan.reserved)) {
      throw new Error("Invalid promotion financial ledger lifecycle");
    }
    committed += plan.committed;
    refunded += plan.refunded;
    if (plan.reserved > 0 && plan.committed === 0 && plan.released === 0) reserved += plan.reserved;
  }
  const netCommitted = committed - refunded;
  if (![committed, refunded, reserved, netCommitted].every(Number.isSafeInteger)) {
    throw new Error("Promotion financial ledger total exceeds safe integer range");
  }

  const complete = input.avitoScopeComplete && listingsMissingSpend === 0 && input.avitoRows.length > 0;
  const unmatched = complete ? Math.max(0, avitoTotal - netCommitted) : undefined;
  const excess = complete ? Math.max(0, netCommitted - avitoTotal) : undefined;
  const hasDifference = complete && avitoTotal !== netCommitted;
  const status: PromotionSpendReconciliationStatus = !input.ledgerAuthorityVerified ? "NOT_AUTHORIZED"
    : !complete ? "INCOMPLETE" : hasDifference ? "DISCREPANCY" : "RECONCILED";
  const caveats: string[] = [];
  if (!input.avitoScopeComplete) caveats.push("Полнота охвата аккаунта Avito не подтверждена; суммы по известным объявлениям не являются полным расходом аккаунта.");
  if (listingsMissingSpend > 0) caveats.push("В части объявлений отсутствует фактический расход на продвижение.");
  if (hasDifference) caveats.push("Разница не классифицируется автоматически как ручная покупка: возможны неполный охват, временное расхождение или неучтённая операция.");
  if (reserved > 0) caveats.push("Резервы показаны отдельно и не считаются фактически потраченными деньгами.");
  if (!input.ledgerAuthorityVerified) caveats.push("Источник финансового журнала не подтверждён как полный и авторитетный для данного аккаунта.");

  return {
    status,
    comparisonPeriod: { from: input.comparisonFrom, to: input.comparisonTo },
    scopeComplete: complete,
    avitoListingCount: input.avitoRows.length,
    listingsWithSpend,
    listingsMissingSpend,
    ...(complete ? { avitoPromoSpendKopecks: avitoTotal, unmatchedAvitoSpendKopecks: unmatched, ledgerExcessKopecks: excess } : {}),
    agentCommittedSpendKopecks: committed,
    agentRefundsKopecks: refunded,
    agentNetCommittedSpendKopecks: netCommitted,
    outstandingReservationsKopecks: reserved,
    caveats,
  };
}
