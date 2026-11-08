import type { Pool } from "pg";
import { reconcilePromotionSpend, type PromotionSpendReconciliationReport } from "../../application/analytics/promotion-spend-reconciliation.js";

export interface PersistedPromotionSpendReconciliation extends PromotionSpendReconciliationReport {
  source: "AVITO_STATS_AND_AGENT_LEDGER";
}

/**
 * Reads one exact Stats window and the complete promotion-ledger lifecycle up
 * to generatedAt. Account-wide scope and ledger authority are explicit gates;
 * they are never inferred from the rows returned by our own database.
 */
export async function loadPromotionSpendReconciliation(input: {
  pool: Pick<Pool, "query">;
  generatedAt: string;
  lookbackDays: number;
  avitoScopeVerified: boolean;
  ledgerAuthorityVerified: boolean;
}): Promise<PersistedPromotionSpendReconciliation | null> {
  if (!Number.isSafeInteger(input.lookbackDays) || input.lookbackDays < 1 || input.lookbackDays > 90) {
    throw new Error("Promotion spend reconciliation lookback must be between 1 and 90 days");
  }
  const generatedMs = Date.parse(input.generatedAt);
  if (!Number.isFinite(generatedMs)) throw new Error("Invalid promotion spend reconciliation timestamp");
  const bounds = await input.pool.query<{
    window_from: Date | string;
    window_to: Date | string;
    listing_count: string;
  }>(`
    SELECT mw.window_from,mw.window_to,COUNT(DISTINCT mw.listing_id)::text AS listing_count
    FROM metric_windows mw
    JOIN listings l ON l.id=mw.listing_id
    WHERE mw.source='avito' AND mw.promo_spend_kopecks IS NOT NULL
      AND mw.window_to <= $1 AND mw.window_from >= $2
      AND l.platform='avito' AND l.external_item_id IS NOT NULL
      AND l.state IN ('PUBLISHED','ACTIVE','PROMOTED','EXPIRING')
    GROUP BY mw.window_from,mw.window_to
    ORDER BY COUNT(DISTINCT mw.listing_id) DESC,mw.window_to DESC
    LIMIT 1
  `, [input.generatedAt, new Date(generatedMs - input.lookbackDays * 86400000).toISOString()]);
  const selected = bounds.rows[0];
  if (!selected) return null;
  const from = new Date(selected.window_from).toISOString();
  const to = new Date(selected.window_to).toISOString();

  const [stats, activeListings, ledger] = await Promise.all([
    input.pool.query<{ listing_id: string; promo_spend_kopecks: string | null; window_from: Date | string; window_to: Date | string }>(`
      SELECT mw.listing_id,mw.promo_spend_kopecks::text,mw.window_from,mw.window_to
      FROM metric_windows mw
      JOIN listings l ON l.id=mw.listing_id
      WHERE mw.source='avito' AND mw.window_from=$1 AND mw.window_to=$2
        AND l.platform='avito' AND l.external_item_id IS NOT NULL
        AND l.state IN ('PUBLISHED','ACTIVE','PROMOTED','EXPIRING')
      ORDER BY mw.listing_id
    `, [from, to]),
    input.pool.query<{ count: string }>(`
      SELECT COUNT(*)::text AS count FROM listings
      WHERE platform='avito' AND external_item_id IS NOT NULL
        AND state IN ('PUBLISHED','ACTIVE','PROMOTED','EXPIRING')
    `),
    input.pool.query<{ action_plan_id: string; entry_type: "RESERVED" | "COMMITTED" | "RELEASED" | "REFUNDED"; amount_kopecks: string; occurred_at: Date | string }>(`
      SELECT fl.action_plan_id,fl.entry_type,fl.amount_kopecks::text,fl.occurred_at
      FROM financial_ledger fl
      JOIN action_plans ap ON ap.id=fl.action_plan_id
      WHERE ap.action_type IN ('AVITO_REALLOCATE_PROMOTION_BUDGET','CPX_SET_MANUAL','CPX_SET_AUTO','CPX_REMOVE')
        AND fl.occurred_at <= $1
      ORDER BY fl.action_plan_id,fl.occurred_at
    `, [input.generatedAt]),
  ]);

  const rows = stats.rows.map((row) => {
    const amount = row.promo_spend_kopecks === null ? null : Number(row.promo_spend_kopecks);
    if (amount !== null && (!Number.isSafeInteger(amount) || amount < 0)) {
      throw new Error("Persisted Avito promotion spend is not a safe integer");
    }
    return {
      listingId: row.listing_id,
      promoSpendKopecks: amount,
      windowFrom: new Date(row.window_from).toISOString(),
      windowTo: new Date(row.window_to).toISOString(),
    };
  });
  const activeCount = Number(activeListings.rows[0]?.count ?? 0);
  if (!Number.isSafeInteger(activeCount) || activeCount < 0) throw new Error("Invalid active Avito listing count");
  const returnedCount = new Set(rows.map((row) => row.listingId)).size;
  const completeScope = input.avitoScopeVerified && activeCount > 0 && returnedCount === activeCount;
  const ledgerEntries = ledger.rows.map((row) => {
    const amount = Number(row.amount_kopecks);
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Persisted promotion ledger amount is invalid");
    return {
      actionPlanId: row.action_plan_id,
      entryType: row.entry_type,
      amountKopecks: amount,
      occurredAt: new Date(row.occurred_at).toISOString(),
    };
  });
  const report = reconcilePromotionSpend({
    comparisonFrom: from,
    comparisonTo: to,
    generatedAt: input.generatedAt,
    avitoScopeComplete: completeScope,
    avitoRows: rows,
    ledgerEntries,
    ledgerAuthorityVerified: input.ledgerAuthorityVerified,
  });
  return { ...report, source: "AVITO_STATS_AND_AGENT_LEDGER" };
}
