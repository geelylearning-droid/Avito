import type { ISODateTime, PropertyStatus } from "../../domain/model.js";

export type AgencyPropertyRelationship =
  | "OWNED"
  | "EXCLUSIVE_MANDATE"
  | "AUTHORIZED_PARTNER"
  | "UNVERIFIED";

export type PropertyInventorySnapshotStatus = "COMPLETE" | "INCOMPLETE" | "FAILED";

export interface PropertyInventorySourceRecord {
  /** Stable ID of this property record in the named technical source. */
  sourceRecordId: string;
  /** Business namespace for external IDs; distinct agencies/systems may reuse the same key. */
  sourceNamespace: string;
  /** Stable property identity in the source; never use a mutable address/title here. */
  externalPropertyKey: string;
  /** Internal property UUID, only after deterministic identity resolution. */
  propertyId?: string;
  /** Original source status retained for audit and mapping review. */
  sourceStatus: string;
  /** Explicit versioned mapping result; unmapped source values must become UNKNOWN. */
  status: PropertyStatus;
  /** Evidence of the agency's legal/business relationship to this property. */
  agencyRelationship: AgencyPropertyRelationship;
  observedAt: ISODateTime;
  occurredAt?: ISODateTime;
  sourceRevision?: string;
}

export interface PropertyInventorySourceSnapshot {
  sourceKey: string;
  scopeKey: string;
  syncRunId: string;
  status: PropertyInventorySnapshotStatus;
  startedAt: ISODateTime;
  completedAt?: ISODateTime;
  /** Complete source boundary, not the newest record timestamp. */
  completeThrough?: ISODateTime;
  pagesRead: number;
  recordsSeen: number;
  records: readonly PropertyInventorySourceRecord[];
}

export interface PropertyInventorySnapshotValidation {
  valid: boolean;
  portfolioComplete: boolean;
  sellableStatusCoverageComplete: boolean;
  errors: string[];
  warnings: string[];
  recordCount: number;
  recordsWithUnverifiedAgencyRelationship: number;
  recordsWithUnknownPropertyStatus: number;
}

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function validTimestamp(value: unknown): value is string {
  return nonEmpty(value) && Number.isFinite(Date.parse(value));
}

/**
 * Validates source evidence before it can be used as an agency inventory snapshot.
 * This is deliberately source-neutral: it does not persist records or resolve identities.
 */
export function validatePropertyInventorySnapshot(
  snapshot: PropertyInventorySourceSnapshot,
): PropertyInventorySnapshotValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!nonEmpty(snapshot.sourceKey)) errors.push("source_key_missing");
  if (!nonEmpty(snapshot.scopeKey)) errors.push("scope_key_missing");
  if (!nonEmpty(snapshot.syncRunId)) errors.push("sync_run_id_missing");
  if (!["COMPLETE", "INCOMPLETE", "FAILED"].includes(snapshot.status)) errors.push("snapshot_status_invalid");
  if (!validTimestamp(snapshot.startedAt)) errors.push("started_at_invalid");
  if (!Number.isInteger(snapshot.pagesRead) || snapshot.pagesRead < 0) errors.push("pages_read_invalid");
  if (!Number.isInteger(snapshot.recordsSeen) || snapshot.recordsSeen < 0) errors.push("records_seen_invalid");
  if (!Array.isArray(snapshot.records)) errors.push("records_invalid");

  const startedAt = Date.parse(snapshot.startedAt);
  if (snapshot.completedAt !== undefined) {
    if (!validTimestamp(snapshot.completedAt)) errors.push("completed_at_invalid");
    else if (Number.isFinite(startedAt) && Date.parse(snapshot.completedAt) < startedAt) errors.push("completion_precedes_start");
  }

  if (snapshot.status === "COMPLETE") {
    if (!validTimestamp(snapshot.completedAt)) errors.push("complete_snapshot_missing_completion_time");
    if (!validTimestamp(snapshot.completeThrough)) errors.push("complete_snapshot_missing_watermark");
    if (!Number.isInteger(snapshot.pagesRead) || snapshot.pagesRead < 1) errors.push("complete_snapshot_has_no_pages");
    if (snapshot.recordsSeen !== snapshot.records.length) errors.push("complete_snapshot_record_count_mismatch");
  } else {
    if (snapshot.completeThrough !== undefined) errors.push("incomplete_snapshot_cannot_advance_watermark");
    if (snapshot.recordsSeen < snapshot.records.length) errors.push("records_seen_below_normalized_record_count");
  }

  const sourceRecordIds = new Set<string>();
  const externalPropertyKeys = new Set<string>();
  let recordsWithUnverifiedAgencyRelationship = 0;
  let recordsWithUnknownPropertyStatus = 0;

  for (const [index, record] of snapshot.records.entries()) {
    const prefix = `record_${index}`;
    if (!nonEmpty(record.sourceRecordId)) errors.push(`${prefix}_source_record_id_missing`);
    else if (sourceRecordIds.has(record.sourceRecordId)) errors.push(`${prefix}_duplicate_source_record_id`);
    else sourceRecordIds.add(record.sourceRecordId);

    if (!nonEmpty(record.sourceNamespace)) errors.push(`${prefix}_source_namespace_missing`);
    if (!nonEmpty(record.externalPropertyKey)) errors.push(`${prefix}_external_property_key_missing`);
    else if (nonEmpty(record.sourceNamespace)) {
      const identityKey = JSON.stringify([record.sourceNamespace.trim(), record.externalPropertyKey.trim()]);
      if (externalPropertyKeys.has(identityKey)) errors.push(`${prefix}_duplicate_external_property_key`);
      else externalPropertyKeys.add(identityKey);
    }

    if (!nonEmpty(record.sourceStatus)) errors.push(`${prefix}_source_status_missing`);
    if (!validTimestamp(record.observedAt)) errors.push(`${prefix}_observed_at_invalid`);
    if (record.occurredAt !== undefined && !validTimestamp(record.occurredAt)) errors.push(`${prefix}_occurred_at_invalid`);
    if (record.propertyId !== undefined && !nonEmpty(record.propertyId)) errors.push(`${prefix}_property_id_invalid`);
    if (record.sourceRevision !== undefined && !nonEmpty(record.sourceRevision)) errors.push(`${prefix}_source_revision_invalid`);

    if (!["AVAILABLE", "RESERVED", "SOLD", "UNAVAILABLE", "UNKNOWN"].includes(record.status)) {
      errors.push(`${prefix}_canonical_status_invalid`);
    } else if (record.status === "UNKNOWN") {
      recordsWithUnknownPropertyStatus += 1;
    }

    if (!["OWNED", "EXCLUSIVE_MANDATE", "AUTHORIZED_PARTNER", "UNVERIFIED"].includes(record.agencyRelationship)) {
      errors.push(`${prefix}_agency_relationship_invalid`);
    } else if (record.agencyRelationship === "UNVERIFIED") {
      recordsWithUnverifiedAgencyRelationship += 1;
    }
  }

  if (recordsWithUnverifiedAgencyRelationship > 0) warnings.push("agency_relationship_unverified");
  if (recordsWithUnknownPropertyStatus > 0) warnings.push("property_status_unknown");

  const valid = errors.length === 0;
  const portfolioComplete = valid && snapshot.status === "COMPLETE"
    && recordsWithUnverifiedAgencyRelationship === 0;
  const sellableStatusCoverageComplete = portfolioComplete && recordsWithUnknownPropertyStatus === 0;

  return {
    valid,
    portfolioComplete,
    sellableStatusCoverageComplete,
    errors,
    warnings,
    recordCount: snapshot.records.length,
    recordsWithUnverifiedAgencyRelationship,
    recordsWithUnknownPropertyStatus,
  };
}
