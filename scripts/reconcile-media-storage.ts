import pg from "pg";
import { LocalMediaStorage } from "../src/infrastructure/storage/local-media-storage.js";

const connectionString = process.env.DATABASE_URL?.trim();
if (!connectionString) {
  process.stderr.write("DATABASE_URL is required for media reconciliation.\n");
  process.exitCode = 2;
} else {
  const pool = new pg.Pool({ connectionString, max: 1 });
  try {
    const rows = await pool.query("SELECT storage_key FROM listing_media WHERE storage_key IS NOT NULL");
    const referenced = new Set<string>(rows.rows.map((row: { storage_key: string }) => row.storage_key));
    const storage = new LocalMediaStorage(process.env.CONTENT_STUDIO_MEDIA_DIR ?? "data/content-studio-media");
    const report = await storage.reconcile(referenced, 24 * 60 * 60 * 1000);
    process.stdout.write(JSON.stringify({
      referencedFiles: referenced.size,
      deletedOrphans: report.deletedOrphans,
      deletedTemporaryFiles: report.deletedTemporaryFiles,
      missingFiles: report.missingFiles,
      errors: report.errors,
      gracePeriodHours: 24,
    }, null, 2) + "\n");
    if (report.missingFiles.length || report.errors.length) process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
