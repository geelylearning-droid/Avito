import { AvitoMcpInventorySource } from "../src/integrations/avito/mcp-inventory-source.js";
import { startAvitoMcpReadRuntime } from "../src/integrations/avito/mcp-read-runtime.js";
import { readCompleteInventory } from "../src/application/ingestion/inventory-sync.js";

async function main(): Promise<void> {
  const capturedAt = new Date().toISOString();
  const runtime = await startAvitoMcpReadRuntime();
  if (!runtime) {
    throw new Error("Avito MCP is not configured; set AVITO_CLIENT_ID, AVITO_CLIENT_SECRET and AVITO_PROFILE_ID (or AVITO_USER_ID)");
  }

  try {
    const snapshot = await readCompleteInventory(
      new AvitoMcpInventorySource(runtime.client),
      capturedAt,
    );
    if (!snapshot.completed) {
      throw new Error("Avito inventory snapshot did not complete within the page safety limit");
    }

    const statusCounts = snapshot.items.reduce<Record<string, number>>((counts, item) => {
      const status = item.status ?? "unknown";
      counts[status] = (counts[status] ?? 0) + 1;
      return counts;
    }, {});

    console.log(JSON.stringify({
      status: "SUCCEEDED",
      transport: "avito-mcp",
      capturedAt: snapshot.capturedAt,
      pagesRead: snapshot.pagesRead,
      listings: snapshot.items.length,
      statusCounts,
      persistence: "not_configured",
    }, null, 2));
  } finally {
    await runtime.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
