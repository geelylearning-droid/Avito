import type { ListingWorkState } from "../../application/agent/portfolio-work-state.js";

export interface WorkStateStore {
  getListingWorkStates(listingIds: readonly string[]): Promise<ListingWorkState[]>;
  saveListingWorkStates(states: readonly ListingWorkState[]): Promise<void>;
}

export class PostgresWorkStateStore implements WorkStateStore {
  constructor(private readonly db: { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> }) {}

  async getListingWorkStates(listingIds: readonly string[]): Promise<ListingWorkState[]> {
    if (!listingIds.length) return [];
    const result = await this.db.query("SELECT listing_id,status,experiment_id,note,updated_at FROM listing_work_states WHERE listing_id = ANY($1)", [listingIds]);
    return result.rows.map((r) => ({
      listingId: r.listing_id, status: r.status,
      ...(r.experiment_id ? { experimentId: r.experiment_id } : {}),
      ...(r.note ? { note: r.note } : {}),
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
  }

  async saveListingWorkStates(states: readonly ListingWorkState[]): Promise<void> {
    for (const s of states) {
      await this.db.query(
        "INSERT INTO listing_work_states(listing_id,status,experiment_id,note,updated_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (listing_id) DO UPDATE SET status=$2,experiment_id=$3,note=$4,updated_at=$5",
        [s.listingId, s.status, s.experimentId ?? null, s.note ?? null, s.updatedAt],
      );
    }
  }
}
