import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";
import { isMigrationFile } from "../src/infrastructure/db/migration-file-filter.js";

const { Pool } = pg;
const lockId = 761829341;

function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("DATABASE_URL is required");

  const pool = new Pool({ connectionString, max: 1 });
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [lockId]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations(
      filename text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now(),
      checksum text
    )`);
    await client.query("ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS checksum text");

    const dir = resolve("migrations");
    const files = (await readdir(dir)).filter(isMigrationFile).sort();

    for (const filename of files) {
      const sql = await readFile(resolve(dir, filename), "utf8");
      const checksum = sha256(sql);
      const done = await client.query<{ checksum: string | null }>(
        "SELECT checksum FROM schema_migrations WHERE filename=$1",
        [filename],
      );

      if (done.rowCount) {
        const stored = done.rows[0]?.checksum;
        if (!stored) {
          // Existing installations predate checksum tracking. Record the current
          // applied bytes once; future changes will then fail closed.
          await client.query(
            "UPDATE schema_migrations SET checksum=$2 WHERE filename=$1 AND checksum IS NULL",
            [filename, checksum],
          );
        } else if (stored !== checksum) {
          throw new Error(`Migration checksum mismatch: ${filename}`);
        }
        continue;
      }

      // Migration files own their transaction boundaries. The runner deliberately
      // does not wrap them in a second BEGIN/COMMIT.
      await client.query(sql);
      await client.query(
        "INSERT INTO schema_migrations(filename, checksum) VALUES ($1, $2)",
        [filename, checksum],
      );
      console.log(`applied ${filename}`);
    }
  } finally {
    try { await client.query("SELECT pg_advisory_unlock($1)", [lockId]); } finally {
      client.release();
      await pool.end();
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Migration failed");
  process.exitCode = 1;
});
