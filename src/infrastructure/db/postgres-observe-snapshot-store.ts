import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { AvitoObserveSnapshot } from "../../application/ingestion/avito-observe-cycle.js";
import type { ObserveSnapshotStore } from "../../application/ingestion/observe-snapshot-store.js";

export class PostgresObserveSnapshotStore implements ObserveSnapshotStore {
  constructor(private readonly pool: Pool) {}

  async saveObserveSnapshot(snapshot: AvitoObserveSnapshot): Promise<void> {
    await this.pool.query(
      `INSERT INTO avito_observe_snapshots
       (id,account_id,captured_at,inventory_complete,inventory_pages,inventory_count,metrics_count,promotion_batches,raw_summary)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
      [
        randomUUID(),
        snapshot.accountId,
        snapshot.capturedAt,
        snapshot.inventory.completed,
        snapshot.inventory.pagesRead,
        snapshot.inventory.items.length,
        snapshot.metrics.length,
        snapshot.promotions.length,
        JSON.stringify({
          itemIds: snapshot.inventory.items.map((x) => x.externalItemId),
          metricItemIds: snapshot.metrics.map((x) => x.itemId),
        }),
      ],
    );
  }
}
