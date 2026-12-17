export interface BulkPreparationPersistenceContext {
  batchId: string;
  itemId: string;
  userId: string;
  batchLeaseToken: string;
  itemClaimToken: string;
}

/** Raised when a worker no longer owns both the batch lease and the item claim. */
export class BulkPreparationLeaseLostError extends Error {
  constructor(message = "Bulk preparation lease or item claim is stale, expired or no longer owned by this worker.") {
    super(message);
    this.name = "BulkPreparationLeaseLostError";
  }
}
