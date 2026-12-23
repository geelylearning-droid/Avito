import pg from "pg";
import { readAvitoRetentionReview } from "../src/application/ingestion/avito-retention-review.js";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) throw new Error("DATABASE_URL is required; no database was queried");
const rawCutoffs = process.env.AVITO_RETENTION_REVIEW_CUTOFFS?.trim();
if (!rawCutoffs) throw new Error("AVITO_RETENTION_REVIEW_CUTOFFS is required; no database was queried");
let cutoffs: unknown;
try { cutoffs = JSON.parse(rawCutoffs); } catch { throw new Error("AVITO_RETENTION_REVIEW_CUTOFFS must be valid JSON"); }
if (!cutoffs || typeof cutoffs !== "object" || Array.isArray(cutoffs)) {
  throw new Error("AVITO_RETENTION_REVIEW_CUTOFFS must be an object with four explicit UTC cutoffs");
}
const pool = new pg.Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 10_000 });
try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const rows = await readAvitoRetentionReview(client, cutoffs as Parameters<typeof readAvitoRetentionReview>[1]);
    await client.query("COMMIT");
    process.stdout.write(JSON.stringify({
      event: "avito_retention_age_review",
      mode: "read_only",
      classification: "age_only_counts_not_deletion_candidates",
      rows,
      deletionAllowed: false,
      limitations: [
        "No legal/privacy-hold store exists; hold exclusions cannot be evaluated.",
        "Backup retention and restore reconciliation are not evaluated.",
        "Cutoffs are caller-supplied review boundaries, not approved retention periods.",
        "No records are selected individually, decrypted, changed or deleted.",
      ],
    }, null, 2) + String.fromCharCode(10));
  } catch {
    try { await client.query("ROLLBACK"); } catch { /* preserve safe failure */ }
    throw new Error("Avito retention age review failed");
  } finally { client.release(); }
} finally { await pool.end(); }
