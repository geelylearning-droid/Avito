import pg from "pg";
import { readAvitoEncryptionKeyUsage } from "../src/application/ingestion/avito-encryption-key-usage-audit.js";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) throw new Error("DATABASE_URL is required; no database was queried");

const pool = new pg.Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 10_000 });
let exitCode = 0;
try {
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    const rows = await readAvitoEncryptionKeyUsage(client);
    await client.query("COMMIT");
    process.stdout.write(JSON.stringify({
      event: "avito_encryption_key_usage_audit",
      mode: "read_only",
      rows,
      retirementAllowed: false,
      note: "Counts only. This report does not decrypt, re-encrypt, delete data, or authorize key retirement.",
    }, null, 2) + "\\n");
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* preserve original failure */ }
    throw error;
  } finally {
    client.release();
  }
} catch (error) {
  exitCode = 1;
  process.stderr.write(JSON.stringify({
    event: "avito_encryption_key_usage_audit_failed",
    errorCode: "KEY_USAGE_AUDIT_FAILED",
  }) + "\\n");
} finally {
  await pool.end();
}
process.exitCode = exitCode;
