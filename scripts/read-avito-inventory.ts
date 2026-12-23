import pg from "pg";
import { AvitoMcpInventorySource } from "../src/integrations/avito/mcp-inventory-source.js";
import { startAvitoMcpReadRuntime } from "../src/integrations/avito/mcp-read-runtime.js";
import { readCompleteInventory } from "../src/application/ingestion/inventory-sync.js";
import { PostgresAvitoInventorySyncStore } from "../src/infrastructure/db/postgres-avito-inventory-sync-store.js";

const { Pool } = pg;

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) throw new Error("DATABASE_URL is required to persist Avito inventory snapshots");

  const startedAt = new Date().toISOString();
  const pool = new Pool({ connectionString: databaseUrl, max: 2, connectionTimeoutMillis: 10_000 });
  let runtime: Awaited<ReturnType<typeof startAvitoMcpReadRuntime>> = undefined;
  try {
    runtime = await startAvitoMcpReadRuntime(process.env, { requiredTools: ["items_get_items_info"] });
    if (!runtime) {
      throw new Error("Avito MCP is not configured; set AVITO_CLIENT_ID, AVITO_CLIENT_SECRET and AVITO_PROFILE_ID (or AVITO_USER_ID)");
    }

    const snapshot = await readCompleteInventory(
      new AvitoMcpInventorySource(runtime.client),
      new Date().toISOString(),
    );
    const completedAt = new Date().toISOString();
    const persisted = await new PostgresAvitoInventorySyncStore(pool).recordSnapshot({
      snapshot,
      startedAt,
      completedAt,
    });
    const statusCounts = snapshot.items.reduce<Record<string, number>>((counts, item) => {
      const status = item.status ?? "unknown";
      counts[status] = (counts[status] ?? 0) + 1;
      return counts;
    }, {});

    console.log(JSON.stringify({
      status: snapshot.completed ? "SUCCEEDED" : "INCOMPLETE",
      transport: "avito-mcp",
      capturedAt: snapshot.capturedAt,
      pagesRead: snapshot.pagesRead,
      listings: snapshot.items.length,
      statusCounts,
      persistence: "SAVED",
      syncRunId: persisted.syncRunId,
      observationsSaved: persisted.observationsSaved,
      missingEvidenceCount: persisted.missingEvidenceCount,
      confirmedMissingCount: persisted.confirmedMissingCount,
      reconciliationApplied: persisted.snapshotComplete,
    }, null, 2));

    if (!snapshot.completed) {
      throw new Error("Avito inventory snapshot was incomplete; partial observations were saved but no missing-listing reconciliation was applied");
    }
  } finally {
    try {
      await runtime?.close();
    } finally {
      await pool.end();
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
