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

  const plans = new Map<string, PromotionSpendLedgerEntry[]>();
  for (const entry of input.ledgerEntries) {
    if (!entry.actionPlanId.trim() || !Number.isSafeInteger(entry.amountKopecks) || entry.amountKopecks <= 0
      || !Number.isFinite(Date.parse(entry.occurredAt))) {
      throw new Error("Invalid promotion financial ledger entry");
    }
    if (Date.parse(entry.occurredAt) > generatedMs) continue;
    const rows = plans.get(entry.actionPlanId) ?? [];
    rows.push(entry);
    plans.set(entry.actionPlanId, rows);
  }

  let committed = 0;
  let refunded = 0;
  let reserved = 0;
  for (const entries of plans.values()) {
    entries.sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
    const reservations = entries.filter((entry) => entry.entryType === "RESERVED");
    const commits = entries.filter((entry) => entry.entryType === "COMMITTED");
    const releases = entries.filter((entry) => entry.entryType === "RELEASED");
    const refunds = entries.filter((entry) => entry.entryType === "REFUNDED");
    const reservation = reservations[0];
    const commit = commits[0];
    const release = releases[0];
    const refundedTotal = refunds.reduce((sum, entry) => sum + entry.amountKopecks, 0);
    if (reservations.length > 1 || commits.length > 1 || releases.length > 1
      || refundedTotal > (commit?.amountKopecks ?? 0)
      || (commit && release)
      || (commit && reservation && commit.amountKopecks !== reservation.amountKopecks)
      || (release && reservation && release.amountKopecks !== reservation.amountKopecks)
      || (commit && reservation && Date.parse(commit.occurredAt) < Date.parse(reservation.occurredAt))
      || (release && reservation && Date.parse(release.occurredAt) < Date.parse(reservation.occurredAt))
      || refunds.some((entry) => !commit || Date.parse(entry.occurredAt) < Date.parse(commit.occurredAt))) {
      throw new Error("Invalid promotion financial ledger lifecycle");
    }
    if (commit && Date.parse(commit.occurredAt) >= fromMs && Date.parse(commit.occurredAt) < toMs) {
      committed += commit.amountKopecks;
    }
    for (const refund of refunds) {
      if (Date.parse(refund.occurredAt) >= fromMs && Date.parse(refund.occurredAt) < toMs) refunded += refund.amountKopecks;
    }
    if (reservation && !commit && !release) reserved += reservation.amountKopecks;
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
