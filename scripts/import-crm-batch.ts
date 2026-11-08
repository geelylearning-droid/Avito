import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";
import { ingestCrmBatch, parseCrmBatchPayload } from "../src/application/ingestion/crm-ingestion.js";
import { PostgresCrmIngestionStore } from "../src/infrastructure/db/postgres-crm-ingestion-store.js";
const { Pool } = pg;

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const positional = args.filter((arg) => arg !== "--apply");
  if (positional.length !== 1 || positional[0]?.startsWith("--")) throw new Error("Usage: npm run crm:import -- <batch.json> [--apply]");
  const raw = await readFile(resolve(positional[0]!), "utf8");
  let decoded: unknown;
  try { decoded = JSON.parse(raw) as unknown; } catch { throw new Error("CRM batch file is not valid JSON"); }
  const payload = parseCrmBatchPayload(decoded);
  if (!apply) {
    const result = await ingestCrmBatch({ store: { async saveBatch() {} }, ...payload });
    console.log(JSON.stringify({ status: "VALIDATED_NOT_IMPORTED", ...result, applyRequired: true }, null, 2));
    return;
  }
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("DATABASE_URL is required with --apply");
  const pool = new Pool({ connectionString, max: 2, connectionTimeoutMillis: 10000 });
  try {
    const result = await ingestCrmBatch({ store: new PostgresCrmIngestionStore(pool), ...payload });
    console.log(JSON.stringify({ status: "IMPORTED", ...result }, null, 2));
  } finally { await pool.end(); }
}
main().catch((error: unknown) => {
  console.error("CRM import failed:", error instanceof Error ? error.message : "unknown error");
  process.exitCode = 1;
});
