import test from "node:test";
import assert from "node:assert/strict";
import { readAvitoRetentionReview } from "../src/application/ingestion/avito-retention-review.js";

test("retention review separates message bodies from identifiers and returns age-only counts", async () => {
  let captured: { sql: string; values: readonly unknown[] } | undefined;
  const rows = [{ dataClass: "message_bodies", status: "older_than_cutoff", rowCount: "4" }];
  const result = await readAvitoRetentionReview({
    async query(sql, values) { captured = { sql, values }; return { rows }; },
  }, {
    messagesBefore: "2026-01-01T00:00:00.000Z",
    conversationsBefore: "2026-01-02T00:00:00.000Z",
    processedWebhookBefore: "2026-01-03T00:00:00.000Z",
    syncRunsBefore: "2026-01-04T00:00:00.000Z",
  });
  assert.deepEqual(result, rows);
  assert.deepEqual(captured?.values, [
    "2026-01-01T00:00:00.000Z", "2026-01-02T00:00:00.000Z",
    "2026-01-03T00:00:00.000Z", "2026-01-04T00:00:00.000Z",
  ]);
  assert.match(captured?.sql ?? "", /body_ciphertext IS NOT NULL AND occurred_at < \\$1/);
  assert.match(captured?.sql ?? "", /'message_identifiers'/);
  assert.match(captured?.sql ?? "", /'conversation_identifiers'/);
  assert.match(captured?.sql ?? "", /status='PROCESSED' AND processed_at < \\$3/);
  assert.match(captured?.sql ?? "", /status IN \\('PENDING','RETRY','PROCESSING','DEAD_LETTER'\\)/);
  assert.doesNotMatch(captured?.sql ?? "", /\\bDELETE\\b/i);
});

test("retention review rejects missing, non-UTC and invalid cutoffs before querying", async () => {
  let called = false;
  const client = { async query() { called = true; return { rows: [] }; } };
  const base = {
    messagesBefore: "2026-01-01T00:00:00.000Z",
    conversationsBefore: "2026-01-02T00:00:00.000Z",
    processedWebhookBefore: "2026-01-03T00:00:00.000Z",
    syncRunsBefore: "2026-01-04T00:00:00.000Z",
  };
  await assert.rejects(() => readAvitoRetentionReview(client, { ...base, messagesBefore: "" }));
  await assert.rejects(() => readAvitoRetentionReview(client, { ...base, messagesBefore: "2026-01-01" }));
  await assert.rejects(() => readAvitoRetentionReview(client, { ...base, messagesBefore: "2026-02-30T00:00:00.000Z" }));
  await assert.rejects(() => readAvitoRetentionReview(client, { ...base, extra: "2026-01-05T00:00:00.000Z" } as never));
  await assert.rejects(() => readAvitoRetentionReview(client, { messagesBefore: base.messagesBefore } as never));
  assert.equal(called, false);
});
