import pg from "pg";
import { runBulkMappingApplicationWorkerOnce } from "../src/application/bulk-publication/mapping-application-worker.js";
import { PostgresBulkPublicationMappingApplicationStore } from "../src/infrastructure/db/postgres-bulk-publication-mapping-application-store.js";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required to run the offline bulk mapping worker.");
}

const pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
try {
  await pool.query("SELECT 1");
  const store = new PostgresBulkPublicationMappingApplicationStore(pool);
  const result = await runBulkMappingApplicationWorkerOnce(store, {
    maxChunks: Number(process.env.BULK_MAPPING_MAX_CHUNKS ?? "100"),
    chunkSize: Number(process.env.BULK_MAPPING_CHUNK_SIZE ?? "100"),
  });
  process.stdout.write(JSON.stringify(result) + "\n");
} catch (error) {
  process.stderr.write((error instanceof Error ? error.message : "Bulk mapping worker failed.") + "\n");
  process.exitCode = 1;
} finally {
  await pool.end();
}
