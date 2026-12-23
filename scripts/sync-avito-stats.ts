import pg from "pg";
import { AvitoMcpStatsSource } from "../src/integrations/avito/mcp-stats-source.js";
import { startAvitoMcpReadRuntime } from "../src/integrations/avito/mcp-read-runtime.js";
import { PostgresAvitoStatsStore } from "../src/infrastructure/db/postgres-avito-stats-store.js";
import { PostgresAvitoStatsSyncRunStore } from "../src/infrastructure/db/postgres-avito-stats-sync-run-store.js";
import { runTrackedAvitoStatsSync } from "../src/application/ingestion/avito-stats-sync-run.js";

const { Pool } = pg;

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(name + " is required");
  return value;
}

function iso(name: string, fallback: string): string {
  const value = process.env[name]?.trim() || fallback;
  if (!Number.isFinite(Date.parse(value))) throw new Error(name + " must be ISO date");
  return value;
}

async function main(): Promise<void> {
  const now = new Date().toISOString();
  const to = iso("AVITO_STATS_TO", now);
  const from = iso("AVITO_STATS_FROM", new Date(Date.parse(to) - 24 * 3600000).toISOString());
  const accountIdValue = process.env.AVITO_USER_ID?.trim() || process.env.AVITO_PROFILE_ID?.trim();
  const accountId = Number(accountIdValue);
  if (!accountIdValue || !Number.isSafeInteger(accountId) || accountId <= 0) {
    throw new Error("AVITO_USER_ID or AVITO_PROFILE_ID must be a positive safe integer for stats sync");
  }

  const pool = new Pool({
    connectionString: required("DATABASE_URL"),
    max: 2,
    connectionTimeoutMillis: 10000,
  });

  let closeRuntime: (() => Promise<void>) | undefined;
  try {
    const runtime = await startAvitoMcpReadRuntime(process.env, { requiredTools: ["items_post_item_analytics"] });
    if (!runtime) {
      throw new Error("Avito MCP is not configured; set AVITO_CLIENT_ID, AVITO_CLIENT_SECRET and AVITO_PROFILE_ID (or AVITO_USER_ID)");
    }
    closeRuntime = runtime.close;

    const result = await runTrackedAvitoStatsSync({
      source: new AvitoMcpStatsSource(runtime.client),
      store: new PostgresAvitoStatsStore(pool),
      runStore: new PostgresAvitoStatsSyncRunStore(pool),
      accountId,
      from,
      to,
      capturedAt: now,
    });
    console.log(JSON.stringify({ status: "SUCCEEDED", transport: "avito-mcp", ...result }, null, 2));
  } finally {
    try {
      await closeRuntime?.();
    } finally {
      await pool.end();
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
