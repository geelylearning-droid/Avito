import pg from "pg";
import { runBulkIntakeWorkerOnce } from "../src/application/bulk-publication/intake-worker.js";
import { PostgresBulkPublicationBatchStore } from "../src/infrastructure/db/postgres-bulk-publication-batch-store.js";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required to run the offline bulk intake worker.");
}

const pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
try {
  await pool.query("SELECT 1");
  const store = new PostgresBulkPublicationBatchStore(pool);
  const result = await runBulkIntakeWorkerOnce(store, {
    batchLimit: Number(process.env.BULK_WORKER_BATCH_LIMIT ?? "10"),
    maxChunks: Number(process.env.BULK_WORKER_MAX_CHUNKS ?? "100"),
    chunkSize: Number(process.env.BULK_WORKER_CHUNK_SIZE ?? "100"),
  });
  process.stdout.write(JSON.stringify(result) + "\n");
} catch (error) {
  process.stderr.write((error instanceof Error ? error.message : "Bulk intake worker failed.") + "\n");
  process.exitCode = 1;
} finally {
  await pool.end();
}
