import {
  createNotionInventorySourceConfigs,
  mapNotionInventorySnapshots,
  type NotionMappedInventory,
} from "../../infrastructure/notion/notion-inventory-mapper.js";
import {
  readNotionDataSourceSnapshot,
  type NotionDataSourceSnapshot,
} from "../../infrastructure/notion/notion-inventory-source.js";
import { NotionApiError, NotionReadOnlyClient } from "../../infrastructure/notion/notion-readonly-client.js";

export type NotionInventoryPreviewStatus = "PREVIEW_ONLY" | "QUARANTINED" | "INCOMPLETE" | "FAILED";

export interface NotionInventoryPreview {
  status: NotionInventoryPreviewStatus;
  queueEligible: false;
  observedAt: string;
  sourceRuns: {
    properties?: Pick<NotionDataSourceSnapshot, "sourceKey" | "scopeKey" | "dataSourceId" | "schemaFingerprint" | "readStatus" | "consistencyStatus" | "startedAt" | "completedAt" | "pagesRead" | "recordsSeen" | "warnings">;
    complexes?: Pick<NotionDataSourceSnapshot, "sourceKey" | "scopeKey" | "dataSourceId" | "schemaFingerprint" | "readStatus" | "consistencyStatus" | "startedAt" | "completedAt" | "pagesRead" | "recordsSeen" | "warnings">;
  };
  summary: {
    propertiesRead: number;
    complexesRead: number;
    quarantinedProperties: number;
    quarantinedComplexes: number;
    propertiesNeedingReview: number;
    complexesNeedingReview: number;
    issues: number;
  };
  mapped?: NotionMappedInventory;
  error?: { code: string; retryable: boolean };
  blockers: readonly string[];
}

function sourceRun(snapshot: NotionDataSourceSnapshot): NotionInventoryPreview["sourceRuns"]["properties"] {
  return {
    sourceKey: snapshot.sourceKey,
    scopeKey: snapshot.scopeKey,
    dataSourceId: snapshot.dataSourceId,
    schemaFingerprint: snapshot.schemaFingerprint,
    readStatus: snapshot.readStatus,
    consistencyStatus: snapshot.consistencyStatus,
    startedAt: snapshot.startedAt,
    completedAt: snapshot.completedAt,
    pagesRead: snapshot.pagesRead,
    recordsSeen: snapshot.recordsSeen,
    warnings: snapshot.warnings,
  };
}

function failedPreview(observedAt: string, error: unknown): NotionInventoryPreview {
  const apiError = error instanceof NotionApiError ? error : undefined;
  return {
    status: "FAILED",
    queueEligible: false,
    observedAt,
    sourceRuns: {},
    summary: {
      propertiesRead: 0,
      complexesRead: 0,
      quarantinedProperties: 0,
      quarantinedComplexes: 0,
      propertiesNeedingReview: 0,
      complexesNeedingReview: 0,
      issues: 0,
    },
    error: {
      code: apiError?.code ?? "NOTION_PREVIEW_FAILED",
      retryable: apiError?.retryable ?? false,
    },
    blockers: ["NOTION_READ_FAILED", "QUEUE_DISABLED"],
  };
}

/**
 * Read-only employee-preview use case. It never writes to Notion or the batch ledger.
 * API pagination completion is reported separately from snapshot consistency.
 */
export async function previewNotionInventory(input: {
  client: NotionReadOnlyClient;
  propertyDataSourceId: string;
  complexDataSourceId: string;
  scopeKey: string;
  observedAt?: string;
}): Promise<NotionInventoryPreview> {
  const observedAt = input.observedAt ?? new Date().toISOString();
  if (!Number.isFinite(Date.parse(observedAt))) throw new Error("NOTION_PREVIEW_OBSERVED_AT_INVALID");
  const configs = createNotionInventorySourceConfigs({
    propertyDataSourceId: input.propertyDataSourceId,
    complexDataSourceId: input.complexDataSourceId,
    scopeKey: input.scopeKey,
  });

  let propertySnapshot: NotionDataSourceSnapshot;
  let complexSnapshot: NotionDataSourceSnapshot;
  try {
    [propertySnapshot, complexSnapshot] = await Promise.all([
      readNotionDataSourceSnapshot(input.client, configs.properties),
      readNotionDataSourceSnapshot(input.client, configs.complexes),
    ]);
  } catch (error) {
    return failedPreview(observedAt, error);
  }

  const sourceRuns = {
    properties: sourceRun(propertySnapshot)!,
    complexes: sourceRun(complexSnapshot)!,
  };
  if (propertySnapshot.readStatus !== "COMPLETE" || complexSnapshot.readStatus !== "COMPLETE") {
    return {
      status: "INCOMPLETE",
      queueEligible: false,
      observedAt,
      sourceRuns,
      summary: {
        propertiesRead: propertySnapshot.recordsSeen,
        complexesRead: complexSnapshot.recordsSeen,
        quarantinedProperties: 0,
        quarantinedComplexes: 0,
        propertiesNeedingReview: 0,
        complexesNeedingReview: 0,
        issues: 0,
      },
      blockers: ["NOTION_PAGINATION_INCOMPLETE", "NOTION_SNAPSHOT_CONSISTENCY_UNVERIFIED", "QUEUE_DISABLED"],
    };
  }

  let mapped: NotionMappedInventory;
  try {
    mapped = mapNotionInventorySnapshots({ propertySnapshot, complexSnapshot, observedAt });
  } catch (error) {
    return failedPreview(observedAt, error);
  }
  const quarantinedProperties = mapped.properties.filter(property => property.readiness === "QUARANTINED").length;
  const quarantinedComplexes = mapped.complexes.filter(complex => complex.readiness === "QUARANTINED").length;
  const status = mapped.readiness === "QUARANTINED" ? "QUARANTINED" : "PREVIEW_ONLY";
  return {
    status,
    queueEligible: false,
    observedAt,
    sourceRuns,
    summary: {
      propertiesRead: mapped.properties.length,
      complexesRead: mapped.complexes.length,
      quarantinedProperties,
      quarantinedComplexes,
      propertiesNeedingReview: mapped.properties.length - quarantinedProperties,
      complexesNeedingReview: mapped.complexes.length - quarantinedComplexes,
      issues: mapped.issues.length,
    },
    mapped,
    blockers: [...mapped.blockers, "QUEUE_DISABLED"],
  };
}
