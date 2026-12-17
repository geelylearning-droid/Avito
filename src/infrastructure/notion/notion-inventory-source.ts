import { createHash } from "node:crypto";
import { NotionReadOnlyClient } from "./notion-readonly-client.js";

export interface NotionDataSourceConfig {
  dataSourceId: string;
  sourceKey: string;
  scopeKey: string;
  /** Property display names are resolved to immutable Notion property IDs at runtime. */
  requiredProperties: readonly string[];
  pageSize?: number;
  maxPages?: number;
  maxRecords?: number;
  /** Aggregate page-payload budget across the full snapshot, separate from per-response cap. */
  maxSnapshotBytes?: number;
  /** Wall-clock budget for one data-source snapshot, including rate-limit waits. */
  maxElapsedMs?: number;
}

export interface NotionPropertySchemaEntry {
  id: string;
  name: string;
  type: string;
  options?: readonly string[];
}

export interface NotionInventoryPage {
  pageId: string;
  lastEditedTime: string;
  url?: string;
  properties: Record<string, unknown>;
}

export interface NotionDataSourceSnapshot {
  sourceKey: string;
  scopeKey: string;
  dataSourceId: string;
  schemaFingerprint: string;
  schema: readonly NotionPropertySchemaEntry[];
  /** All pages were read within the Notion query depth; not a stable snapshot guarantee. */
  readStatus: "COMPLETE" | "INCOMPLETE";
  /** Notion data-source pagination does not provide snapshot isolation. */
  consistencyStatus: "UNVERIFIED";
  startedAt: string;
  completedAt: string;
  pagesRead: number;
  recordsSeen: number;
  pages: readonly NotionInventoryPage[];
  warnings: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(value: unknown, code: string): string {
  if (typeof value !== "string" || !value.trim()) throw new Error(code);
  return value;
}

function stableFingerprint(entries: readonly NotionPropertySchemaEntry[]): string {
  const canonical = [...entries]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map(entry => [entry.id, entry.name, entry.type, ...(entry.options ? [...entry.options].sort() : [])].join("\u001f"))
    .join("\u001e");
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

function parseSchema(payload: Record<string, unknown>): NotionPropertySchemaEntry[] {
  const properties = payload.properties;
  if (!isRecord(properties)) throw new Error("notion_schema_properties_missing");
  const entries: NotionPropertySchemaEntry[] = [];
  for (const [name, raw] of Object.entries(properties)) {
    if (!isRecord(raw)) throw new Error("notion_schema_property_invalid");
    const type = requiredString(raw.type, "notion_schema_property_type_missing");
    let options: string[] | undefined;
    if (type === "select" || type === "multi_select" || type === "status") {
      const config = raw[type];
      if (!isRecord(config) || !Array.isArray(config.options)) throw new Error("notion_schema_select_options_missing");
      options = config.options.map(option => {
        if (!isRecord(option)) throw new Error("notion_schema_select_option_invalid");
        return requiredString(option.name, "notion_schema_select_option_name_missing");
      });
    }
    entries.push({
      id: requiredString(raw.id, "notion_schema_property_id_missing"),
      name,
      type,
      ...(options ? { options } : {}),
    });
  }
  if (entries.length === 0) throw new Error("notion_schema_empty");
  const ids = new Set<string>();
  for (const entry of entries) {
    if (ids.has(entry.id)) throw new Error("notion_schema_duplicate_property_id");
    ids.add(entry.id);
  }
  return entries;
}

function parsePage(raw: unknown): NotionInventoryPage {
  if (!isRecord(raw) || !isRecord(raw.properties)) throw new Error("notion_page_shape_invalid");
  const pageId = requiredString(raw.id, "notion_page_id_missing");
  const lastEditedTime = requiredString(raw.last_edited_time, "notion_page_revision_missing");
  if (!Number.isFinite(Date.parse(lastEditedTime))) throw new Error("notion_page_revision_invalid");
  return {
    pageId,
    lastEditedTime,
    ...(typeof raw.url === "string" ? { url: raw.url } : {}),
    properties: raw.properties,
  };
}

/**
 * Read-only, bounded snapshot reader for a Notion data source.
 * It never writes to Notion or the canonical property database.
 */
export async function readNotionDataSourceSnapshot(
  client: NotionReadOnlyClient,
  config: NotionDataSourceConfig,
): Promise<NotionDataSourceSnapshot> {
  const startedAt = new Date().toISOString();
  const pageSize = Math.max(1, Math.min(100, config.pageSize ?? 100));
  const maxPages = Math.max(1, Math.min(500, config.maxPages ?? 100));
  const maxRecords = Math.max(1, Math.min(10_000, config.maxRecords ?? 10_000));
  const maxSnapshotBytes = Math.max(1_048_576, Math.min(128 * 1024 * 1024, config.maxSnapshotBytes ?? 64 * 1024 * 1024));
  const maxElapsedMs = Math.max(1, Math.min(15 * 60_000, config.maxElapsedMs ?? 180_000));
  const deadlineAt = Date.now() + maxElapsedMs;

  const source = await client.retrieveDataSource(config.dataSourceId);
  if (source.object !== "data_source") throw new Error("notion_data_source_id_not_a_data_source");
  const schema = parseSchema(source);
  const byName = new Map(schema.map(entry => [entry.name, entry]));
  const missing = config.requiredProperties.filter(name => !byName.has(name));
  if (missing.length) throw new Error(`notion_required_properties_missing:${missing.join(",")}`);
  const propertyIds = config.requiredProperties.map(name => byName.get(name)!.id);

  const pages: NotionInventoryPage[] = [];
  const cursors = new Set<string>();
  const warnings: string[] = [];
  let cursor: string | undefined;
  let pagesRead = 0;
  let hasMore = true;
  let apiReportedIncomplete = false;
  let snapshotBytes = 0;
  let timeLimitReached = false;
  let schemaChangedDuringRead = false;

  while (hasMore && pagesRead < maxPages && pages.length < maxRecords) {
    if (Date.now() >= deadlineAt) { timeLimitReached = true; break; }
    const response = await client.queryDataSource(config.dataSourceId, {
      page_size: Math.min(pageSize, maxRecords - pages.length),
      filter_properties: propertyIds,
      ...(cursor ? { start_cursor: cursor } : {}),
    });
    if (!Array.isArray(response.results)) throw new Error("notion_query_results_invalid");
    if (response.results.length > Math.min(pageSize, maxRecords - pages.length)) throw new Error("notion_query_page_size_exceeded");
    if (typeof response.has_more !== "boolean") throw new Error("notion_query_has_more_invalid");
    const requestStatus = isRecord(response.request_status) ? response.request_status : undefined;
    if (requestStatus?.type === "incomplete") apiReportedIncomplete = true;
    for (const rawPage of response.results) {
      const pageBytes = Buffer.byteLength(JSON.stringify(rawPage), "utf8");
      if (snapshotBytes + pageBytes > maxSnapshotBytes) {
        throw new Error("notion_snapshot_size_limit_exceeded");
      }
      snapshotBytes += pageBytes;
      pages.push(parsePage(rawPage));
    }
    pagesRead += 1;
    if (Date.now() >= deadlineAt) timeLimitReached = true;
    hasMore = response.has_more === true;
    if (timeLimitReached) break;
    if (hasMore) {
      const next = requiredString(response.next_cursor, "notion_next_cursor_missing");
      if (cursors.has(next)) throw new Error("notion_pagination_cursor_loop");
      cursors.add(next);
      cursor = next;
    } else {
      cursor = undefined;
    }
  }

  if (!timeLimitReached && Date.now() < deadlineAt) {
    const finalSource = await client.retrieveDataSource(config.dataSourceId);
    if (finalSource.object !== "data_source") throw new Error("notion_data_source_changed_during_read");
    const finalFingerprint = stableFingerprint(parseSchema(finalSource));
    if (finalFingerprint !== stableFingerprint(schema)) schemaChangedDuringRead = true;
    if (Date.now() >= deadlineAt) timeLimitReached = true;
  }
  const recordLimitReached = pages.length >= maxRecords;
  if (hasMore) warnings.push(recordLimitReached ? "record_limit_reached" : "page_limit_reached");
  else if (recordLimitReached) warnings.push("record_limit_boundary_reached");
  if (apiReportedIncomplete) warnings.push("notion_request_incomplete");
  if (timeLimitReached) warnings.push("snapshot_time_limit_reached");
  if (schemaChangedDuringRead) warnings.push("schema_changed_during_read");
  const completedAt = new Date().toISOString();
  return {
    sourceKey: config.sourceKey,
    scopeKey: config.scopeKey,
    dataSourceId: config.dataSourceId,
    schemaFingerprint: stableFingerprint(schema),
    schema,
    readStatus: hasMore || recordLimitReached || apiReportedIncomplete || timeLimitReached || schemaChangedDuringRead ? "INCOMPLETE" : "COMPLETE",
    consistencyStatus: "UNVERIFIED",
    startedAt,
    completedAt,
    pagesRead,
    recordsSeen: pages.length,
    pages,
    warnings,
  };
}
