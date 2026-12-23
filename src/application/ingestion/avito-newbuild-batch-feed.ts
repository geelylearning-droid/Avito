import type { PropertyPassportVersion } from "../../domain/property-passport.js";
import type { AvitoAutoloadField } from "../../integrations/avito/autoload-category-schema.js";
import { buildNewBuildIntakeFromApprovedPassport } from "../content/newbuild-intake-from-passport.js";
import {
  buildAvitoAutoloadXmlFeed,
  type AvitoAutoloadXmlFeedIssue,
  type AvitoAutoloadXmlFeedRecord,
} from "./avito-autoload-xml-feed.js";
import { mapNewBuildLotToAvitoAutoloadRecord } from "./avito-newbuild-autoload-mapper.js";

export interface AvitoNewBuildBatchFeedCheckpoint {
  lotId: string;
  status: "PENDING" | "RUNNING" | "GENERATED" | "BLOCKED" | "FAILED";
  contentVersionIds: readonly string[];
}

export interface AvitoNewBuildBatchFeedContentVersion {
  id: string;
  title: string;
  description: string;
  complianceStatus?: "PENDING" | "PASSED" | "REVIEW" | "BLOCKED";
  newBuildAcceptance?: Record<string, unknown>;
}

export interface AvitoNewBuildBatchFeedInput {
  passport: PropertyPassportVersion;
  latestApprovedPassportVersion: number;
  checkpoints: readonly AvitoNewBuildBatchFeedCheckpoint[];
  contentVersions: readonly AvitoNewBuildBatchFeedContentVersion[];
  category: string;
  fields: readonly AvitoAutoloadField[];
  configuredValues?: Readonly<Record<string, unknown>>;
  asOf?: string;
}

export interface AvitoNewBuildBatchFeedResult {
  valid: boolean;
  complete: boolean;
  requestedCount: number;
  generatedCount: number;
  recordsValidated: number;
  xml?: string;
  errors: Array<AvitoAutoloadXmlFeedIssue & { lotId?: string }>;
  warnings: Array<AvitoAutoloadXmlFeedIssue & { lotId?: string }>;
}

/**
 * Builds a deterministic, read-only XML preview from a durable generation batch.
 * Every checkpoint must be GENERATED and every passport version must match the
 * approved version used for the feed; incomplete lots are never silently omitted.
 */
export function buildAvitoNewBuildBatchXmlFeed(
  input: AvitoNewBuildBatchFeedInput,
): AvitoNewBuildBatchFeedResult {
  const errors: AvitoNewBuildBatchFeedResult["errors"] = [];
  const warnings: AvitoNewBuildBatchFeedResult["warnings"] = [];
  const requestedCount = input.checkpoints.length;
  if (!requestedCount || requestedCount > 500) {
    errors.push({ code: "BATCH_SIZE_INVALID", tag: "", message: "An Avito batch feed requires between 1 and 500 apartment lots" });
    return { valid: false, complete: false, requestedCount, generatedCount: 0, recordsValidated: 0, errors, warnings };
  }
  if (input.passport.status !== "APPROVED") {
    errors.push({ code: "PASSPORT_NOT_APPROVED", tag: "", message: "The exact passport version used for the batch must be approved before feed generation" });
    return { valid: false, complete: false, requestedCount, generatedCount: 0, recordsValidated: 0, errors, warnings };
  }
  if (!Number.isSafeInteger(input.latestApprovedPassportVersion) ||
      input.latestApprovedPassportVersion < input.passport.version ||
      input.latestApprovedPassportVersion !== input.passport.version) {
    errors.push({
      code: "PASSPORT_VERSION_SUPERSEDED",
      tag: "",
      message: "A newer approved passport version exists; regenerate this batch from the latest approved snapshot before XML export",
    });
    return { valid: false, complete: false, requestedCount, generatedCount: 0, recordsValidated: 0, errors, warnings };
  }
  const versionsById = new Map(input.contentVersions.map((item) => [item.id, item]));
  const records: AvitoAutoloadXmlFeedRecord[] = [];
  let generatedCount = 0;
  const asOf = input.asOf ?? new Date().toISOString();

  for (const checkpoint of input.checkpoints) {
    if (checkpoint.status !== "GENERATED") {
      errors.push({
        code: "BATCH_LOT_NOT_GENERATED",
        tag: "Id",
        message: "The lot has no successfully generated draft and cannot be included in a complete Avito feed",
        lotId: checkpoint.lotId,
      });
      continue;
    }
    generatedCount += 1;
    const primaryId = checkpoint.contentVersionIds[0];
    const primary = primaryId ? versionsById.get(primaryId) : undefined;
    if (!primary || !primary.title.trim() || !primary.description.trim()) {
      errors.push({
        code: "BATCH_PRIMARY_DRAFT_MISSING",
        tag: "Title",
        message: "The generated lot has no persisted primary title and description",
        lotId: checkpoint.lotId,
      });
      continue;
    }
    if (primary.complianceStatus !== "PASSED") {
      errors.push({
        code: "CONTENT_COMPLIANCE_NOT_PASSED",
        tag: "Description",
        message: primary.complianceStatus
          ? "The primary listing draft has compliance status " + primary.complianceStatus + "; only PASSED content can enter an Avito XML feed"
          : "The primary listing draft has no persisted compliance status; it cannot enter an Avito XML feed",
        lotId: checkpoint.lotId,
      });
      continue;
    }
    const acceptanceStatus = primary.newBuildAcceptance?.status;
    if (acceptanceStatus !== "READY") {
      errors.push({
        code: "NEWBUILD_COPY_NOT_READY",
        tag: "Description",
        message: typeof acceptanceStatus === "string"
          ? "The primary listing draft has editorial acceptance status " + acceptanceStatus + "; READY is required for an Avito XML feed"
          : "The primary listing draft has no persisted editorial acceptance report; READY is required for an Avito XML feed",
        lotId: checkpoint.lotId,
      });
      continue;
    }
    const intake = buildNewBuildIntakeFromApprovedPassport(input.passport, checkpoint.lotId, asOf);
    for (const issue of intake.issues) {
      const target = issue.severity === "ERROR" ? errors : warnings;
      target.push({ code: issue.code, tag: "", message: issue.message, lotId: checkpoint.lotId });
    }
    if (!intake.valid || !intake.profile) continue;

    const mapped = mapNewBuildLotToAvitoAutoloadRecord({
      profile: intake.profile,
      lotId: checkpoint.lotId,
      category: input.category,
      title: primary.title,
      description: primary.description,
      images: intake.imageUrls,
      fields: input.fields,
      ...(input.configuredValues ? { configuredValues: input.configuredValues } : {}),
      asOf,
    });
    errors.push(...mapped.errors.map((issue) => ({ ...issue, lotId: checkpoint.lotId })));
    warnings.push(...mapped.warnings.map((issue) => ({ ...issue, lotId: checkpoint.lotId })));
    if (mapped.record) records.push(mapped.record);
  }

  let recordsValidated = 0;
  if (records.length) {
    const feed = buildAvitoAutoloadXmlFeed(input.fields, records);
    recordsValidated = feed.recordsValidated;
    errors.push(...feed.errors.map((issue) => ({
      ...issue,
      ...(issue.recordIndex ? { lotId: records[issue.recordIndex - 1]?.id } : {}),
    })));
    warnings.push(...feed.warnings.map((issue) => ({
      ...issue,
      ...(issue.recordIndex ? { lotId: records[issue.recordIndex - 1]?.id } : {}),
    })));
    const complete = errors.length === 0 && warnings.length === 0 &&
      generatedCount === requestedCount && records.length === requestedCount && feed.complete;
    return {
      valid: errors.length === 0,
      complete,
      requestedCount,
      generatedCount,
      recordsValidated,
      ...(complete && feed.xml ? { xml: feed.xml } : {}),
      errors,
      warnings,
    };
  }

  return {
    valid: errors.length === 0,
    complete: false,
    requestedCount,
    generatedCount,
    recordsValidated,
    errors,
    warnings,
  };
}
