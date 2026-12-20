import { createHash } from "node:crypto";

interface QueryResult {
  rows: Array<Record<string, unknown>>;
  rowCount?: number | null;
}
interface DbClient {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  release(): void;
}
interface DbPool { connect(): Promise<DbClient>; }

export interface CachedPublicResponse {
  url: string;
  statusCode: number;
  contentType: string;
  body: Uint8Array;
  etag?: string;
  lastModified?: string;
  fetchedAt: string;
  expiresAt: string;
}
export interface ResearchRunRecord {
  runId: string;
  passportId?: string;
  inputKind: "PUBLIC_URL" | "COMPLEX_NAME";
  inputValue: string;
  status: "QUEUED" | "RUNNING" | "PAUSED" | "COMPLETED" | "FAILED" | "CANCELLED";
  checkpoint: Record<string, unknown>;
  resolvedComplexName?: string;
  resolvedCity?: string;
  sourceCount: number;
  fetchCount: number;
  cacheHitCount: number;
}
function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}
function canonicalHttpUrl(input: string): URL {
  const url = new URL(input);
  if ((url.protocol !== "https:" && url.protocol !== "http:") ||
      url.username || url.password || !url.hostname) {
    throw new Error("Only credential-free HTTP(S) URLs may be cached.");
  }
  url.hash = "";
  return url;
}
function cacheKey(url: string): string {
  return sha256(Buffer.from(canonicalHttpUrl(url).toString(), "utf8"));
}
function safeJson(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

export interface ResearchRunStartResult {
  disposition: "STARTED" | "RECOVERED" | "IN_PROGRESS";
  run: ResearchRunRecord;
}

function mapResearchRunRow(row: Record<string, unknown>): ResearchRunRecord {
  return {
    runId: String(row.run_id),
    ...(row.passport_id ? { passportId: String(row.passport_id) } : {}),
    inputKind: String(row.input_kind) as ResearchRunRecord["inputKind"],
    inputValue: String(row.input_value),
    status: String(row.status) as ResearchRunRecord["status"],
    checkpoint: safeJson(row.checkpoint),
    ...(row.resolved_complex_name ? { resolvedComplexName: String(row.resolved_complex_name) } : {}),
    ...(row.resolved_city ? { resolvedCity: String(row.resolved_city) } : {}),
    sourceCount: Number(row.source_count),
    fetchCount: Number(row.fetch_count),
    cacheHitCount: Number(row.cache_hit_count),
  };
}

/**
 * PostgreSQL operational store for public-page response caching and resumable
 * research runs. Cache contents are never promoted to passport evidence here.
 */
export class PostgresPropertyResearchStore {
  constructor(private readonly pool: DbPool, private readonly now: () => Date = () => new Date()) {}

  async getFreshResponse(url: string): Promise<CachedPublicResponse | null> {
    const key = cacheKey(url);
    const client = await this.pool.connect();
    try {
      const result = await client.query(
        `SELECT canonical_url, http_status, content_type, content_bytes, etag, last_modified,
                fetched_at, expires_at, content_sha256, byte_size
         FROM property_research_source_cache
         WHERE cache_key=$1 AND expires_at > $2`,
        [key, this.now()],
      );
      const row = result.rows[0];
      if (!row) return null;
      const body = Buffer.from(row.content_bytes as Uint8Array);
      const digest = sha256(body);
      if (digest !== String(row.content_sha256).trim().toLowerCase() ||
          body.byteLength !== Number(row.byte_size)) {
        throw new Error("Cached public response failed integrity validation.");
      }
      return {
        url: String(row.canonical_url),
        statusCode: Number(row.http_status),
        contentType: String(row.content_type ?? ""),
        body,
        ...(row.etag ? { etag: String(row.etag) } : {}),
        ...(row.last_modified ? { lastModified: String(row.last_modified) } : {}),
        fetchedAt: new Date(String(row.fetched_at)).toISOString(),
        expiresAt: new Date(String(row.expires_at)).toISOString(),
      };
    } finally { client.release(); }
  }

  async putResponse(input: CachedPublicResponse): Promise<void> {
    const body = Buffer.from(input.body);
    const digest = sha256(body);
    const fetchedAt = new Date(input.fetchedAt);
    const expiresAt = new Date(input.expiresAt);
    if (!Number.isFinite(fetchedAt.getTime()) || !Number.isFinite(expiresAt.getTime()) ||
        expiresAt <= fetchedAt || body.byteLength > 5 * 1024 * 1024 ||
        input.statusCode < 100 || input.statusCode > 599) {
      throw new Error("Cached response metadata is invalid.");
    }
    const canonical = canonicalHttpUrl(input.url);
    const client = await this.pool.connect();
    try {
      await client.query(
        `INSERT INTO property_research_source_cache
          (cache_key, canonical_url, origin, fetched_at, expires_at, http_status, content_type,
           etag, last_modified, content_sha256, content_bytes, byte_size)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT (cache_key) DO UPDATE SET
           canonical_url=EXCLUDED.canonical_url, origin=EXCLUDED.origin,
           fetched_at=EXCLUDED.fetched_at, expires_at=EXCLUDED.expires_at,
           http_status=EXCLUDED.http_status, content_type=EXCLUDED.content_type,
           etag=EXCLUDED.etag, last_modified=EXCLUDED.last_modified,
           content_sha256=EXCLUDED.content_sha256, content_bytes=EXCLUDED.content_bytes,
           byte_size=EXCLUDED.byte_size`,
        [cacheKey(canonical.toString()), canonical.toString(), canonical.origin, fetchedAt, expiresAt,
          input.statusCode, input.contentType, input.etag ?? null, input.lastModified ?? null,
          digest, body, body.byteLength],
      );
    } finally { client.release(); }
  }

  async saveRun(run: ResearchRunRecord): Promise<void> {
    if (!run.runId.trim() || !run.inputValue.trim() ||
        !Number.isSafeInteger(run.sourceCount) || run.sourceCount < 0 ||
        !Number.isSafeInteger(run.fetchCount) || run.fetchCount < 0 ||
        !Number.isSafeInteger(run.cacheHitCount) || run.cacheHitCount < 0) {
      throw new Error("Research run record is invalid.");
    }
    const completedAt = run.status === "COMPLETED" ? this.now() : null;
    const client = await this.pool.connect();
    try {
      await client.query(
        `INSERT INTO property_research_runs
          (run_id, passport_id, status, input_kind, input_value, resolved_complex_name, resolved_city,
           checkpoint, source_count, fetch_count, cache_hit_count, started_at, updated_at, completed_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$12,$13)
         ON CONFLICT (run_id) DO UPDATE SET
           passport_id=EXCLUDED.passport_id, status=EXCLUDED.status,
           resolved_complex_name=EXCLUDED.resolved_complex_name, resolved_city=EXCLUDED.resolved_city,
           checkpoint=EXCLUDED.checkpoint, source_count=EXCLUDED.source_count,
           fetch_count=EXCLUDED.fetch_count, cache_hit_count=EXCLUDED.cache_hit_count,
           updated_at=EXCLUDED.updated_at, completed_at=EXCLUDED.completed_at`,
        [run.runId, run.passportId ?? null, run.status, run.inputKind, run.inputValue,
          run.resolvedComplexName ?? null, run.resolvedCity ?? null, JSON.stringify(run.checkpoint),
          run.sourceCount, run.fetchCount, run.cacheHitCount, this.now(), completedAt],
      );
    } finally { client.release(); }
  }

  /**
   * Serialize intake starts per public URL. A live run is reused as IN_PROGRESS;
   * abandoned RUNNING and checkpointed FAILED runs are reclaimed atomically.
   */
  async startOrClaimRun(
    newRun: ResearchRunRecord,
    staleBefore: Date,
  ): Promise<ResearchRunStartResult> {
    if (!newRun.runId.trim() || !newRun.inputValue.trim() ||
        newRun.inputKind !== "PUBLIC_URL" || !Number.isFinite(staleBefore.getTime())) {
      throw new Error("A valid public research run and stale cutoff are required.");
    }
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT pg_advisory_xact_lock(hashtext('avito-property-research-run'), hashtext($1))",
        [newRun.inputValue],
      );
      const selected = await client.query(
        `SELECT run_id, passport_id, input_kind, input_value, status, checkpoint,
                resolved_complex_name, resolved_city, source_count, fetch_count, cache_hit_count,
                updated_at
         FROM property_research_runs
         WHERE input_kind='PUBLIC_URL' AND input_value=$1
           AND (
             status IN ('RUNNING','QUEUED')
             OR (status='FAILED' AND checkpoint ? 'lastSafeCheckpoint')
           )
         ORDER BY updated_at DESC
         LIMIT 1
         FOR UPDATE`,
        [newRun.inputValue],
      );
      const existing = selected.rows[0];
      if (existing) {
        const updatedAt = new Date(String(existing.updated_at));
        const active = ["RUNNING", "QUEUED"].includes(String(existing.status)) &&
          updatedAt.getTime() >= staleBefore.getTime();
        if (active) {
          await client.query("COMMIT");
          return { disposition: "IN_PROGRESS", run: mapResearchRunRow(existing) };
        }
        await client.query(
          "UPDATE property_research_runs SET status='RUNNING', updated_at=$2 WHERE run_id=$1",
          [String(existing.run_id), this.now()],
        );
        await client.query("COMMIT");
        return {
          disposition: "RECOVERED",
          run: { ...mapResearchRunRow(existing), status: "RUNNING" },
        };
      }

      const now = this.now();
      await client.query(
        `INSERT INTO property_research_runs
          (run_id, status, input_kind, input_value, checkpoint, source_count, fetch_count,
           cache_hit_count, started_at, updated_at)
         VALUES ($1,'RUNNING',$2,$3,$4::jsonb,$5,$6,$7,$8,$8)`,
        [newRun.runId, newRun.inputKind, newRun.inputValue, JSON.stringify(newRun.checkpoint),
          newRun.sourceCount, newRun.fetchCount, newRun.cacheHitCount, now],
      );
      await client.query("COMMIT");
      return { disposition: "STARTED", run: newRun };
    } catch (error) {
      try { await client.query("ROLLBACK"); } catch { /* preserve original error */ }
      throw error;
    } finally { client.release(); }
  }

  /**
   * Atomically claims one abandoned RUNNING intake for the same input.
   * The updated_at lease prevents two concurrent retries from claiming it.
   */
  async claimRecoverableRunForInput(inputValue: string, staleBefore: Date): Promise<ResearchRunRecord | null> {
    if (!inputValue.trim() || !Number.isFinite(staleBefore.getTime())) {
      throw new Error("A valid research input and stale cutoff are required.");
    }
    const client = await this.pool.connect();
    try {
      const result = await client.query(
        `WITH candidate AS (
           SELECT run_id FROM property_research_runs
           WHERE input_kind='PUBLIC_URL' AND input_value=$1
             AND (
               (status='RUNNING' AND updated_at < $2)
               OR (status='FAILED' AND checkpoint ? 'lastSafeCheckpoint')
             )
           ORDER BY updated_at ASC
           FOR UPDATE SKIP LOCKED
           LIMIT 1
         )
         UPDATE property_research_runs AS run
         SET status='RUNNING', updated_at=$3
         FROM candidate
         WHERE run.run_id=candidate.run_id
         RETURNING run.run_id, run.passport_id, run.input_kind, run.input_value, run.status,
                   run.checkpoint, run.resolved_complex_name, run.resolved_city,
                   run.source_count, run.fetch_count, run.cache_hit_count`,
        [inputValue, staleBefore, this.now()],
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        runId: String(row.run_id),
        ...(row.passport_id ? { passportId: String(row.passport_id) } : {}),
        inputKind: String(row.input_kind) as ResearchRunRecord["inputKind"],
        inputValue: String(row.input_value),
        status: String(row.status) as ResearchRunRecord["status"],
        checkpoint: safeJson(row.checkpoint),
        ...(row.resolved_complex_name ? { resolvedComplexName: String(row.resolved_complex_name) } : {}),
        ...(row.resolved_city ? { resolvedCity: String(row.resolved_city) } : {}),
        sourceCount: Number(row.source_count),
        fetchCount: Number(row.fetch_count),
        cacheHitCount: Number(row.cache_hit_count),
      };
    } finally { client.release(); }
  }

  async touchRun(runId: string): Promise<void> {
    if (!runId.trim()) throw new Error("Research run ID is required.");
    const client = await this.pool.connect();
    try {
      await client.query(
        "UPDATE property_research_runs SET updated_at=$2 WHERE run_id=$1 AND status='RUNNING'",
        [runId, this.now()],
      );
    } finally { client.release(); }
  }

  async hasPassportVersion(versionId: string): Promise<boolean> {
    if (!versionId.trim()) return false;
    const client = await this.pool.connect();
    try {
      const result = await client.query(
        "SELECT 1 FROM property_passport_versions WHERE version_id=$1 LIMIT 1",
        [versionId],
      );
      return result.rows.length > 0;
    } finally { client.release(); }
  }

  async loadRun(runId: string): Promise<ResearchRunRecord | null> {
    const client = await this.pool.connect();
    try {
      const result = await client.query(
        `SELECT run_id, passport_id, input_kind, input_value, status, checkpoint,
                resolved_complex_name, resolved_city, source_count, fetch_count, cache_hit_count
         FROM property_research_runs WHERE run_id=$1`,
        [runId],
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        runId: String(row.run_id),
        ...(row.passport_id ? { passportId: String(row.passport_id) } : {}),
        inputKind: String(row.input_kind) as ResearchRunRecord["inputKind"],
        inputValue: String(row.input_value),
        status: String(row.status) as ResearchRunRecord["status"],
        checkpoint: safeJson(row.checkpoint),
        ...(row.resolved_complex_name ? { resolvedComplexName: String(row.resolved_complex_name) } : {}),
        ...(row.resolved_city ? { resolvedCity: String(row.resolved_city) } : {}),
        sourceCount: Number(row.source_count),
        fetchCount: Number(row.fetch_count),
        cacheHitCount: Number(row.cache_hit_count),
      };
    } finally { client.release(); }
  }
}
