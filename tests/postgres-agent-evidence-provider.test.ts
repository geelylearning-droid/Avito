import assert from "node:assert/strict";
import test from "node:test";
import { PostgresAgentEvidenceProvider } from "../src/infrastructure/db/postgres-agent-evidence-provider.js";

test("source_records source column is authoritative and AI facts are excluded", async () => {
  const queries: Array<{ sql: string; params?: unknown[] }> = [];
  const db = {
    async query(sql: string, params?: unknown[]) {
      queries.push({ sql, params });
      return {
        rows: [
          {
            source: "ai", source_record_id: "ai-fact", observed_at: "2026-10-28T00:00:00.000Z",
            verified_at: "2026-10-29T00:00:00.000Z", confidence: 1,
            payload: { key: "rooms", value: 2 },
          },
          {
            source: "property_system", source_record_id: "trusted-fact", observed_at: "2026-10-28T00:00:00.000Z",
            verified_at: "2026-10-29T00:00:00.000Z", confidence: 0.9,
            payload: { key: "areaM2", value: 61.4, source: "ai" },
          },
          {
            source: "untrusted_source", source_record_id: "unknown-fact", observed_at: "2026-10-28T00:00:00.000Z",
            verified_at: "2026-10-29T00:00:00.000Z", confidence: 1,
            payload: { key: "address", value: "Unknown street" },
          },
        ],
      };
    },
  };
  const provider = new PostgresAgentEvidenceProvider(db as never);

  const facts = await provider.loadFacts("property-1");

  assert.equal(queries.length, 1);
  assert.ok(queries[0]?.sql.includes("SELECT source,source_record_id"));
  assert.deepEqual(facts, [{
    key: "areaM2",
    value: 61.4,
    provenance: {
      source: "property_system",
      sourceRecordId: "trusted-fact",
      observedAt: "2026-10-28T00:00:00.000Z",
      verifiedAt: "2026-10-29T00:00:00.000Z",
      confidence: 0.9,
    },
  }]);
});
