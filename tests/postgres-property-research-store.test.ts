import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { PostgresPropertyResearchStore } from "../src/infrastructure/db/postgres-property-research-store.js";

type Row = Record<string, unknown>;
class FakeClient {
  calls: Array<{ sql: string; params: unknown[] }> = [];
  rows: Row[] = [];
  async query(sql: string, params: unknown[] = []) {
    this.calls.push({ sql, params });
    return { rows: this.rows, rowCount: this.rows.length };
  }
  release() {}
}
class FakePool {
  client = new FakeClient();
  async connect() { return this.client; }
}
const digest = (body: Uint8Array) => createHash("sha256").update(body).digest("hex");

test("cache lookup canonicalizes URL and rejects expired entries", async () => {
  const pool = new FakePool();
  const now = new Date("2026-12-21T10:00:00.000Z");
  const store = new PostgresPropertyResearchStore(pool as never, () => now);
  const body = Buffer.from("<html>ok</html>");
  pool.client.rows = [{
    canonical_url: "https://example.org/page",
    http_status: 200,
    content_type: "text/html",
    content_bytes: body,
    etag: '"v1"',
    last_modified: null,
    fetched_at: "2026-12-21T09:00:00.000Z",
    expires_at: "2026-12-22T09:00:00.000Z",
    content_sha256: digest(body),
    byte_size: body.length,
  }];
  const hit = await store.getFreshResponse("https://example.org/page#section");
  assert.equal(hit?.url, "https://example.org/page");
  assert.deepEqual(Buffer.from(hit?.body ?? []), body);
  assert.match(pool.client.calls[0]?.sql ?? "", /expires_at > \$2/);
  assert.equal(pool.client.calls[0]?.params[1], now);
});

test("cache lookup fails closed when stored bytes do not match the digest", async () => {
  const pool = new FakePool();
  const store = new PostgresPropertyResearchStore(pool as never);
  const body = Buffer.from("tampered");
  pool.client.rows = [{
    canonical_url: "https://example.org/",
    http_status: 200,
    content_type: "text/html",
    content_bytes: body,
    fetched_at: "2026-12-21T09:00:00.000Z",
    expires_at: "2026-12-22T09:00:00.000Z",
    content_sha256: "0".repeat(64),
    byte_size: body.length,
  }];
  await assert.rejects(() => store.getFreshResponse("https://example.org/"), /integrity validation/);
});

test("cache writes persist canonical URL, digest and byte size", async () => {
  const pool = new FakePool();
  const store = new PostgresPropertyResearchStore(pool as never, () => new Date("2026-12-21T10:00:00Z"));
  const body = Buffer.from("page");
  await store.putResponse({
    url: "https://example.org/page#fragment",
    statusCode: 200,
    contentType: "text/html",
    body,
    fetchedAt: "2026-12-21T09:00:00Z",
    expiresAt: "2026-12-22T09:00:00Z",
  });
  const call = pool.client.calls[0];
  assert.ok(call);
  assert.match(call.sql, /ON CONFLICT \(cache_key\) DO UPDATE/);
  assert.equal(call.params[1], "https://example.org/page");
  assert.equal(call.params[9], digest(body));
  assert.equal(call.params[11], body.length);
});

test("research run can be saved and loaded with checkpoint and counters", async () => {
  const pool = new FakePool();
  const store = new PostgresPropertyResearchStore(pool as never, () => new Date("2026-12-21T10:00:00Z"));
  await store.saveRun({
    runId: "run-1",
    inputKind: "PUBLIC_URL",
    inputValue: "https://example.org/project",
    status: "PAUSED",
    checkpoint: { nextPage: 3, seen: ["a", "b"] },
    sourceCount: 2,
    fetchCount: 4,
    cacheHitCount: 1,
  });
  assert.match(pool.client.calls[0]?.sql ?? "", /property_research_runs/);
  pool.client.rows = [{
    run_id: "run-1", passport_id: null, input_kind: "PUBLIC_URL",
    input_value: "https://example.org/project", status: "PAUSED",
    checkpoint: { nextPage: 3, seen: ["a", "b"] },
    resolved_complex_name: null, resolved_city: null,
    source_count: 2, fetch_count: 4, cache_hit_count: 1,
  }];
  const run = await store.loadRun("run-1");
  assert.equal(run?.status, "PAUSED");
  assert.equal(run?.checkpoint.nextPage, 3);
  assert.equal(run?.cacheHitCount, 1);
});


test("startOrClaimRun creates a new run when no active or recoverable run exists", async () => {
  const pool = new FakePool();
  const store = new PostgresPropertyResearchStore(pool as never, () => new Date("2026-12-21T12:00:00Z"));
  const result = await store.startOrClaimRun({
    runId: "run-new",
    inputKind: "PUBLIC_URL",
    inputValue: "https://example.org/project",
    status: "RUNNING",
    checkpoint: { phase: "STARTED" },
    sourceCount: 0,
    fetchCount: 0,
    cacheHitCount: 0,
  }, new Date("2026-12-21T11:58:00Z"));
  assert.equal(result.disposition, "STARTED");
  assert.equal(result.run.runId, "run-new");
  assert.match(pool.client.calls[1]?.sql ?? "", /pg_advisory_xact_lock/);
  assert.match(pool.client.calls[3]?.sql ?? "", /INSERT INTO property_research_runs/);
  assert.equal(pool.client.calls.at(-1)?.sql, "COMMIT");
});

test("startOrClaimRun returns IN_PROGRESS instead of creating a duplicate active run", async () => {
  const pool = new FakePool();
  const store = new PostgresPropertyResearchStore(pool as never, () => new Date("2026-12-21T12:00:00Z"));
  pool.client.rows = [{
    run_id: "run-active",
    passport_id: null,
    input_kind: "PUBLIC_URL",
    input_value: "https://example.org/project",
    status: "RUNNING",
    checkpoint: { phase: "COLLECTING" },
    resolved_complex_name: null,
    resolved_city: null,
    source_count: 1,
    fetch_count: 2,
    cache_hit_count: 1,
    updated_at: "2026-12-21T11:59:30Z",
  }];
  const result = await store.startOrClaimRun({
    runId: "run-new",
    inputKind: "PUBLIC_URL",
    inputValue: "https://example.org/project",
    status: "RUNNING",
    checkpoint: { phase: "STARTED" },
    sourceCount: 0,
    fetchCount: 0,
    cacheHitCount: 0,
  }, new Date("2026-12-21T11:58:00Z"));
  assert.equal(result.disposition, "IN_PROGRESS");
  assert.equal(result.run.runId, "run-active");
  assert.equal(pool.client.calls.some(call => call.sql.includes("INSERT INTO property_research_runs")), false);
});

test("startOrClaimRun reclaims stale or checkpointed failed runs", async () => {
  const pool = new FakePool();
  const store = new PostgresPropertyResearchStore(pool as never, () => new Date("2026-12-21T12:00:00Z"));
  pool.client.rows = [{
    run_id: "run-failed",
    passport_id: null,
    input_kind: "PUBLIC_URL",
    input_value: "https://example.org/project",
    status: "FAILED",
    checkpoint: { phase: "FAILED", lastSafeCheckpoint: { phase: "SEED_FETCHED" } },
    resolved_complex_name: null,
    resolved_city: null,
    source_count: 1,
    fetch_count: 1,
    cache_hit_count: 0,
    updated_at: "2026-12-21T11:50:00Z",
  }];
  const result = await store.startOrClaimRun({
    runId: "run-new",
    inputKind: "PUBLIC_URL",
    inputValue: "https://example.org/project",
    status: "RUNNING",
    checkpoint: { phase: "STARTED" },
    sourceCount: 0,
    fetchCount: 0,
    cacheHitCount: 0,
  }, new Date("2026-12-21T11:58:00Z"));
  assert.equal(result.disposition, "RECOVERED");
  assert.equal(result.run.runId, "run-failed");
  assert.equal(result.run.status, "RUNNING");
  assert.match(pool.client.calls.at(-2)?.sql ?? "", /SET status='RUNNING'/);
});

test("passport version existence can be checked before replaying a persistence checkpoint", async () => {
  const pool = new FakePool();
  const store = new PostgresPropertyResearchStore(pool as never);
  pool.client.rows = [{ "?column?": 1 }];
  assert.equal(await store.hasPassportVersion("version-1"), true);
  assert.match(pool.client.calls[0]?.sql ?? "", /property_passport_versions/);
  pool.client.rows = [];
  assert.equal(await store.hasPassportVersion("version-missing"), false);
});


test("run heartbeat refreshes updated_at only while the run is active", async () => {
  const pool = new FakePool();
  const now = new Date("2026-12-21T12:00:00Z");
  const store = new PostgresPropertyResearchStore(pool as never, () => now);
  await store.touchRun("run-active");
  assert.match(pool.client.calls[0]?.sql ?? "", /status='RUNNING'/);
  assert.match(pool.client.calls[0]?.sql ?? "", /updated_at=\$2/);
  assert.deepEqual(pool.client.calls[0]?.params, ["run-active", now]);
});


test("startOrClaimRun reclaims a RUNNING run only after its heartbeat expires", async () => {
  const pool = new FakePool();
  const store = new PostgresPropertyResearchStore(pool as never, () => new Date("2026-12-21T12:00:00Z"));
  pool.client.rows = [{
    run_id: "run-abandoned",
    passport_id: null,
    input_kind: "PUBLIC_URL",
    input_value: "https://example.org/project",
    status: "RUNNING",
    checkpoint: { phase: "COLLECTING" },
    resolved_complex_name: null,
    resolved_city: null,
    source_count: 1,
    fetch_count: 3,
    cache_hit_count: 1,
    updated_at: "2026-12-21T11:50:00Z",
  }];
  const result = await store.startOrClaimRun({
    runId: "run-new",
    inputKind: "PUBLIC_URL",
    inputValue: "https://example.org/project",
    status: "RUNNING",
    checkpoint: { phase: "STARTED" },
    sourceCount: 0,
    fetchCount: 0,
    cacheHitCount: 0,
  }, new Date("2026-12-21T11:58:00Z"));
  assert.equal(result.disposition, "RECOVERED");
  assert.equal(result.run.runId, "run-abandoned");
  assert.equal(result.run.status, "RUNNING");
});


test("startOrClaimRun canonicalizes public URLs before deduplicating them", async () => {
  const pool = new FakePool();
  const store = new PostgresPropertyResearchStore(pool as never);
  const result = await store.startOrClaimRun({
    runId: "run-canonical",
    inputKind: "PUBLIC_URL",
    inputValue: "https://EXAMPLE.org/project#details",
    status: "RUNNING",
    checkpoint: { phase: "STARTED" },
    sourceCount: 0,
    fetchCount: 0,
    cacheHitCount: 0,
  }, new Date(Date.now() - 120_000));
  assert.equal(result.run.inputValue, "https://example.org/project");
  assert.equal(pool.client.calls[2]?.params[0], "https://example.org/project");
  assert.equal(pool.client.calls[3]?.params[2], "https://example.org/project");
});


test("run heartbeat durably checkpoints fetch counters during collection", async () => {
  const pool = new FakePool();
  const now = new Date("2026-12-21T12:00:00Z");
  const store = new PostgresPropertyResearchStore(pool as never, () => now);
  await store.touchRun("run-active", { fetchCount: 7, cacheHitCount: 3 });
  assert.match(pool.client.calls[0]?.sql ?? "", /fetch_count=\$3/);
  assert.match(pool.client.calls[0]?.sql ?? "", /cache_hit_count=\$4/);
  assert.deepEqual(pool.client.calls[0]?.params, ["run-active", now, 7, 3]);
});


test("expired cache lookup returns validator metadata after verifying stored bytes", async () => {
  const pool = new FakePool();
  const body = Buffer.from("<html>stale but reusable</html>");
  pool.client.rows = [{
    canonical_url: "https://example.org/project",
    http_status: 200,
    content_type: "text/html",
    content_bytes: body,
    etag: '"project-v2"',
    last_modified: "Sun, 20 Dec 2026 10:00:00 GMT",
    fetched_at: "2026-12-20T10:00:00.000Z",
    expires_at: "2026-12-20T11:00:00.000Z",
    content_sha256: digest(body),
    byte_size: body.length,
  }];
  const store = new PostgresPropertyResearchStore(pool as never);
  const cached = await store.getCachedResponse("https://example.org/project#section");
  assert.equal(cached?.etag, '"project-v2"');
  assert.equal(cached?.lastModified, "Sun, 20 Dec 2026 10:00:00 GMT");
  assert.deepEqual(Buffer.from(cached?.body ?? []), body);
  assert.doesNotMatch(pool.client.calls[0]?.sql ?? "", /expires_at >/);
});
