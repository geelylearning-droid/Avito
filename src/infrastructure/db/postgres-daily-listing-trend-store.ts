import type { DailyListingObservation } from "../../application/analytics/daily-listing-trend.js";

export class PostgresDailyListingTrendStore {
  constructor(private readonly db: {
    query<T = any>(sql: string, params?: unknown[]): Promise<{ rowCount?: number | null; rows: T[] }>;
  }) {}

  /**
   * Idempotently stores one row per listing and UTC day. Later, more complete
   * CRM evidence can mature a cohort; older/incomplete syncs cannot overwrite
   * a newer complete observation.
   */
  async recordObservations(input: {
    observations: readonly DailyListingObservation[];
    crmLeadsCompleteThrough?: string;
    crmFinancialsCompleteThrough?: string;
  }): Promise<number> {
    if (!input.observations.length) return 0;
    const rows = input.observations.map((row) => ({
      listing_id: row.listingId,
      observation_day: row.day.slice(0, 10),
      metric_window_id: row.metricWindowId,
      stats_captured_at: row.statsCapturedAt,
      views: row.views ?? null,
      contacts: row.contacts ?? null,
      spend_kopecks: row.spendKopecks ?? null,
      qualified_leads: row.qualifiedLeads ?? null,
      qualified_lead_coverage: row.qualifiedLeadCoverage,
      crm_leads_complete_through: input.crmLeadsCompleteThrough ?? null,
      margin_kopecks: row.marginKopecks ?? null,
      financial_evidence: row.financialEvidence,
      cohort_matures_at: row.cohortMaturesAt,
      crm_financials_complete_through: input.crmFinancialsCompleteThrough ?? null,
    }));
    const result = await this.db.query(`
      INSERT INTO daily_listing_trend_observations (
        listing_id,observation_day,metric_window_id,stats_captured_at,
        views,contacts,spend_kopecks,qualified_leads,qualified_lead_coverage,
        crm_leads_complete_through,margin_kopecks,financial_evidence,
        cohort_matures_at,crm_financials_complete_through
      )
      SELECT x.listing_id,x.observation_day,x.metric_window_id,x.stats_captured_at,
        x.views,x.contacts,x.spend_kopecks,x.qualified_leads,x.qualified_lead_coverage,
        x.crm_leads_complete_through,x.margin_kopecks,x.financial_evidence,
        x.cohort_matures_at,x.crm_financials_complete_through
      FROM jsonb_to_recordset($1::jsonb) AS x(
        listing_id uuid,observation_day date,metric_window_id uuid,stats_captured_at timestamptz,
        views bigint,contacts bigint,spend_kopecks bigint,qualified_leads bigint,
        qualified_lead_coverage text,crm_leads_complete_through timestamptz,
        margin_kopecks bigint,financial_evidence text,cohort_matures_at timestamptz,
        crm_financials_complete_through timestamptz
      )
      ON CONFLICT (listing_id,observation_day) DO UPDATE SET
        metric_window_id=CASE WHEN EXCLUDED.stats_captured_at >= daily_listing_trend_observations.stats_captured_at
          THEN EXCLUDED.metric_window_id ELSE daily_listing_trend_observations.metric_window_id END,
        stats_captured_at=GREATEST(daily_listing_trend_observations.stats_captured_at,EXCLUDED.stats_captured_at),
        views=CASE WHEN EXCLUDED.stats_captured_at >= daily_listing_trend_observations.stats_captured_at
          THEN EXCLUDED.views ELSE daily_listing_trend_observations.views END,
        contacts=CASE WHEN EXCLUDED.stats_captured_at >= daily_listing_trend_observations.stats_captured_at
          THEN EXCLUDED.contacts ELSE daily_listing_trend_observations.contacts END,
        spend_kopecks=CASE WHEN EXCLUDED.stats_captured_at >= daily_listing_trend_observations.stats_captured_at
          THEN EXCLUDED.spend_kopecks ELSE daily_listing_trend_observations.spend_kopecks END,
        qualified_leads=CASE
          WHEN EXCLUDED.crm_leads_complete_through IS NOT NULL
            AND (daily_listing_trend_observations.crm_leads_complete_through IS NULL
              OR EXCLUDED.crm_leads_complete_through >= daily_listing_trend_observations.crm_leads_complete_through)
          THEN EXCLUDED.qualified_leads ELSE daily_listing_trend_observations.qualified_leads END,
        qualified_lead_coverage=CASE
          WHEN EXCLUDED.crm_leads_complete_through IS NOT NULL
            AND (daily_listing_trend_observations.crm_leads_complete_through IS NULL
              OR EXCLUDED.crm_leads_complete_through >= daily_listing_trend_observations.crm_leads_complete_through)
          THEN EXCLUDED.qualified_lead_coverage ELSE daily_listing_trend_observations.qualified_lead_coverage END,
        crm_leads_complete_through=GREATEST(daily_listing_trend_observations.crm_leads_complete_through,EXCLUDED.crm_leads_complete_through),
        margin_kopecks=CASE
          WHEN EXCLUDED.financial_evidence <> 'IMMATURE'
            AND EXCLUDED.crm_financials_complete_through IS NOT NULL
            AND (daily_listing_trend_observations.crm_financials_complete_through IS NULL
              OR EXCLUDED.crm_financials_complete_through >= daily_listing_trend_observations.crm_financials_complete_through)
          THEN EXCLUDED.margin_kopecks ELSE daily_listing_trend_observations.margin_kopecks END,
        financial_evidence=CASE
          WHEN EXCLUDED.financial_evidence <> 'IMMATURE'
            AND EXCLUDED.crm_financials_complete_through IS NOT NULL
            AND (daily_listing_trend_observations.crm_financials_complete_through IS NULL
              OR EXCLUDED.crm_financials_complete_through >= daily_listing_trend_observations.crm_financials_complete_through)
          THEN EXCLUDED.financial_evidence ELSE daily_listing_trend_observations.financial_evidence END,
        crm_financials_complete_through=GREATEST(daily_listing_trend_observations.crm_financials_complete_through,EXCLUDED.crm_financials_complete_through),
        updated_at=now()
      RETURNING listing_id
    `, [JSON.stringify(rows)]);
    return result.rowCount ?? result.rows.length;
  }
  async listHistory(input: { listingId: string; days?: number }): Promise<Array<{
    day: string;
    views: string | null;
    contacts: string | null;
    spendKopecks: string | null;
    qualifiedLeads: string | null;
    qualifiedLeadCoverage: string;
    marginKopecks: string | null;
    financialEvidence: string;
    cohortMaturesAt: string;
    statsCapturedAt: string;
  }>> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.listingId)) {
      throw new Error("Invalid daily trend listing ID");
    }
    const days = input.days ?? 30;
    if (!Number.isSafeInteger(days) || days < 1 || days > 180) throw new Error("Invalid daily trend history days");
    const result = await this.db.query<{
      observation_day: Date | string; views: string | null; contacts: string | null;
      spend_kopecks: string | null; qualified_leads: string | null; qualified_lead_coverage: string;
      margin_kopecks: string | null; financial_evidence: string; cohort_matures_at: Date | string;
      stats_captured_at: Date | string;
    }>(`
      SELECT observation_day,views,contacts,spend_kopecks,qualified_leads,qualified_lead_coverage,
        margin_kopecks,financial_evidence,cohort_matures_at,stats_captured_at
      FROM daily_listing_trend_observations
      WHERE listing_id=$1 AND observation_day >= (CURRENT_DATE - ($2::int - 1))
      ORDER BY observation_day ASC
    `, [input.listingId, days]);
    return result.rows.map((row) => ({
      day: row.observation_day instanceof Date ? row.observation_day.toISOString().slice(0,10) : String(row.observation_day).slice(0,10),
      views: row.views, contacts: row.contacts, spendKopecks: row.spend_kopecks,
      qualifiedLeads: row.qualified_leads, qualifiedLeadCoverage: row.qualified_lead_coverage,
      marginKopecks: row.margin_kopecks, financialEvidence: row.financial_evidence,
      cohortMaturesAt: new Date(row.cohort_matures_at).toISOString(),
      statsCapturedAt: new Date(row.stats_captured_at).toISOString(),
    }));
  }

}
