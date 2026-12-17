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

export class BulkPreparationAuthorizationError extends Error {
  constructor(message = "Bulk preparation employee authorization is no longer valid.") {
    super(message);
    this.name = "BulkPreparationAuthorizationError";
  }
}

export class BulkPreparationIdentityConflictError extends Error {
  constructor(message = "The source identity is already bound to a different canonical property or passport.") {
    super(message);
    this.name = "BulkPreparationIdentityConflictError";
  }
}

export class BulkPreparationHeartbeatError extends Error {
  constructor(message = "Bulk preparation heartbeat failed; worker must stop without completing the chunk.", options?: ErrorOptions) {
    super(message, options);
    this.name = "BulkPreparationHeartbeatError";
  }
}
