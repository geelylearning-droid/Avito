export interface AvitoReadSyncStatus {
  accountId: number;
  inventory: null | {
    status: "SUCCEEDED" | "INCOMPLETE" | "FAILED";
    startedAt: string;
    completedAt: string | null;
    pagesRead: number;
    recordsSeen: number;
    observationsSaved: number;
    snapshotComplete: boolean;
    errorCode: string | null;
  };
  statistics: null | {
    status: "RUNNING" | "SUCCEEDED" | "FAILED";
    startedAt: string;
    completedAt: string | null;
    windowFrom: string;
    windowTo: string;
    requested: number;
    received: number;
    saved: number;
    errorCode: string | null;
    metrics: null | {
      windows: number;
      impressions: number | null;
      views: number | null;
      contacts: number | null;
      spendKopecks: number | null;
      promoSpendKopecks: number | null;
    };
  };
}

export class PostgresAvitoReadSyncStatusStore {
  constructor(private readonly db: { query(sql: string, params?: unknown[]): Promise<{ rows: Array<Record<string, unknown>> }> }) {}

  async getLatest(accountId: number): Promise<AvitoReadSyncStatus> {
    if (!Number.isSafeInteger(accountId) || accountId <= 0) {
      throw new Error("Avito status account ID must be a positive safe integer");
    }
    const [inventoryResult, statsResult] = await Promise.all([
      this.db.query(
        `SELECT run.id,run.status,run.started_at,run.completed_at,run.pages_read,run.records_seen,
          run.snapshot_complete,run.error_code,
          (SELECT COUNT(*)::int FROM inventory_observations observation WHERE observation.sync_run_id=run.id) AS observations_saved
        FROM sync_runs run
        WHERE run.source='avito-mcp' AND run.capability='inventory'
        ORDER BY run.started_at DESC,run.id DESC LIMIT 1`,
      ),
      this.db.query(
        `SELECT id,status,requested_from,requested_to,started_at,completed_at,
          requested_count,received_count,saved_count,error_code
        FROM avito_stats_sync_runs
        WHERE account_id=$1
        ORDER BY started_at DESC,id DESC LIMIT 1`,
        [accountId],
      ),
    ]);

    const inventoryRow = inventoryResult.rows[0];
    const statsRow = statsResult.rows[0];
    let statistics: AvitoReadSyncStatus["statistics"] = null;
    if (statsRow) {
      const metricsResult = await this.db.query(
        `SELECT COUNT(*)::int AS windows,
          CASE WHEN COUNT(impressions)=COUNT(*) THEN SUM(impressions)::bigint ELSE NULL END AS impressions,
          CASE WHEN COUNT(views)=COUNT(*) THEN SUM(views)::bigint ELSE NULL END AS views,
          CASE WHEN COUNT(contacts)=COUNT(*) THEN SUM(contacts)::bigint ELSE NULL END AS contacts,
          CASE WHEN COUNT(spend_kopecks)=COUNT(*) THEN SUM(spend_kopecks)::bigint ELSE NULL END AS spend_kopecks,
          CASE WHEN COUNT(promo_spend_kopecks)=COUNT(*) THEN SUM(promo_spend_kopecks)::bigint ELSE NULL END AS promo_spend_kopecks
        FROM metric_windows
        WHERE source='avito' AND window_from=$1 AND window_to=$2
          AND captured_at >= $3 AND captured_at <= COALESCE($4::timestamptz,now())
          AND listing_id IN (SELECT id FROM listings WHERE platform='avito')`,
        [statsRow.requested_from, statsRow.requested_to, statsRow.started_at, statsRow.completed_at ?? null],
      );
      const metric = metricsResult.rows[0];
      const nullableNumber = (value: unknown): number | null => value === null || value === undefined ? null : Number(value);
      statistics = {
        status: String(statsRow.status) as "RUNNING" | "SUCCEEDED" | "FAILED",
        startedAt: new Date(String(statsRow.started_at)).toISOString(),
        completedAt: statsRow.completed_at ? new Date(String(statsRow.completed_at)).toISOString() : null,
        windowFrom: new Date(String(statsRow.requested_from)).toISOString(),
        windowTo: new Date(String(statsRow.requested_to)).toISOString(),
        requested: Number(statsRow.requested_count ?? 0),
        received: Number(statsRow.received_count ?? 0),
        saved: Number(statsRow.saved_count ?? 0),
        errorCode: statsRow.error_code === null || statsRow.error_code === undefined ? null : String(statsRow.error_code),
        metrics: {
          windows: Number(metric?.windows ?? 0),
          impressions: nullableNumber(metric?.impressions),
          views: nullableNumber(metric?.views),
          contacts: nullableNumber(metric?.contacts),
          spendKopecks: nullableNumber(metric?.spend_kopecks),
          promoSpendKopecks: nullableNumber(metric?.promo_spend_kopecks),
        },
      };
    }

    return {
      accountId,
      inventory: inventoryRow ? {
        status: String(inventoryRow.status) as "SUCCEEDED" | "INCOMPLETE" | "FAILED",
        startedAt: new Date(String(inventoryRow.started_at)).toISOString(),
        completedAt: inventoryRow.completed_at ? new Date(String(inventoryRow.completed_at)).toISOString() : null,
        pagesRead: Number(inventoryRow.pages_read ?? 0),
        recordsSeen: Number(inventoryRow.records_seen ?? 0),
        observationsSaved: Number(inventoryRow.observations_saved ?? 0),
        snapshotComplete: inventoryRow.snapshot_complete === true,
        errorCode: inventoryRow.error_code === null || inventoryRow.error_code === undefined ? null : String(inventoryRow.error_code),
      } : null,
      statistics,
    };
  }
}
