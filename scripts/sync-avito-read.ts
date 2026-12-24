import pg from "pg";
import { AvitoMcpInventorySource } from "../src/integrations/avito/mcp-inventory-source.js";
import { AvitoMcpStatsSource } from "../src/integrations/avito/mcp-stats-source.js";
import { startAvitoMcpReadRuntime } from "../src/integrations/avito/mcp-read-runtime.js";
import { runAvitoReadSync } from "../src/application/ingestion/avito-read-sync.js";
import { PostgresAvitoInventorySyncStore } from "../src/infrastructure/db/postgres-avito-inventory-sync-store.js";
import { PostgresAvitoStatsStore } from "../src/infrastructure/db/postgres-avito-stats-store.js";
import { PostgresAvitoStatsSyncRunStore } from "../src/infrastructure/db/postgres-avito-stats-sync-run-store.js";

const { Pool } = pg;

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(name + " is required");
  return value;
}

function readIso(name: string, fallback: string): string {
  const value = process.env[name]?.trim() || fallback;
  if (!Number.isFinite(Date.parse(value))) throw new Error(name + " must be a valid ISO date");
  return value;
}

async function main(): Promise<void> {
  const accountValue = process.env.AVITO_USER_ID?.trim() || process.env.AVITO_PROFILE_ID?.trim();
  const accountId = Number(accountValue);
  if (!accountValue || !Number.isSafeInteger(accountId) || accountId <= 0) {
    throw new Error("AVITO_USER_ID or AVITO_PROFILE_ID must be a positive safe integer");
  }

  const capturedAt = new Date().toISOString();
  const to = readIso("AVITO_STATS_TO", capturedAt);
  const from = readIso("AVITO_STATS_FROM", new Date(Date.parse(to) - 24 * 60 * 60 * 1000).toISOString());
  if (Date.parse(from) >= Date.parse(to)) throw new Error("AVITO_STATS_FROM must be earlier than AVITO_STATS_TO");

  const pool = new Pool({
    connectionString: required("DATABASE_URL"),
    max: 4,
    connectionTimeoutMillis: 10_000,
  });
  const lockClient = await pool.connect();
  let runtime: Awaited<ReturnType<typeof startAvitoMcpReadRuntime>> = undefined;
  let lockAcquired = false;
  try {
    const lock = await lockClient.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock($1::bigint) AS locked",
      [String(730002n * 1_000_000_000_000n + BigInt(accountId))],
    );
    lockAcquired = lock.rows[0]?.locked === true;
    if (!lockAcquired) {
      throw new Error("An Avito read sync is already running for this account");
    }

    runtime = await startAvitoMcpReadRuntime(process.env);
    if (!runtime) {
      throw new Error("Avito MCP is not configured; set AVITO_CLIENT_ID, AVITO_CLIENT_SECRET and AVITO_PROFILE_ID (or AVITO_USER_ID)");
    }

    const result = await runAvitoReadSync({
      accountId,
      from,
      to,
      startedAt: capturedAt,
      capturedAt,
      availableTools: runtime.availableTools,
      inventorySource: new AvitoMcpInventorySource(runtime.client),
      inventoryStore: new PostgresAvitoInventorySyncStore(pool),
      statsSource: new AvitoMcpStatsSource(runtime.client),
      statsStore: new PostgresAvitoStatsStore(pool),
      statsRunStore: new PostgresAvitoStatsSyncRunStore(pool),
    });

    console.log(JSON.stringify({
      ...result,
      transport: "avito-mcp",
      accountLock: "ACQUIRED_AND_RELEASED",
    }, null, 2));
    if (result.status !== "SUCCEEDED") process.exitCode = 1;
  } finally {
    try {
      await runtime?.close();
    } finally {
      try {
        if (lockAcquired) {
          await lockClient.query("SELECT pg_advisory_unlock($1::bigint)", [String(730002n * 1_000_000_000_000n + BigInt(accountId))]);
        }
      } finally {
        lockClient.release();
        await pool.end();
      }
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Avito read sync failed");
  process.exitCode = 1;
});
