import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { cp, mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { LocalMediaStorage } from "../src/infrastructure/storage/local-media-storage.js";

const { Pool } = pg;

function run(binary: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${binary} exited with code ${code}: ${output.slice(-4000)}`));
    });
  });
}

function databaseUrl(base: string, database: string): string {
  const url = new URL(base);
  url.pathname = `/${database}`;
  return url.toString();
}

async function main(): Promise<void> {
  const baseUrl = process.env.TEST_DATABASE_URL?.trim();
  if (!baseUrl) throw new Error("TEST_DATABASE_URL is required");
  const parsed = new URL(baseUrl);
  const baseDatabase = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  if (!baseDatabase.toLowerCase().includes("test") || !["localhost", "127.0.0.1"].includes(parsed.hostname)) {
    throw new Error("Restore drill is restricted to a localhost database whose name contains 'test'");
  }

  await run("pg_dump", ["--version"]);
  await run("pg_restore", ["--version"]);

  const suffix = randomUUID().replace(/-/g, "");
  const sourceDatabase = `content_studio_restore_source_${suffix}`;
  const restoredDatabase = `content_studio_restore_target_${suffix}`;
  const sourceUrl = databaseUrl(baseUrl, sourceDatabase);
  const restoredUrl = databaseUrl(baseUrl, restoredDatabase);
  const workDir = await mkdtemp(join(tmpdir(), "content-studio-restore-drill-"));
  const dumpPath = join(workDir, "database.dump");
  const sourceMediaDir = join(workDir, "source-media");
  const backupMediaDir = join(workDir, "backup-media");
  const restoredMediaDir = join(workDir, "restored-media");
  const admin = new Pool({ connectionString: baseUrl, max: 1 });
  let sourceCreated = false;
  let targetCreated = false;

  try {
    await admin.query(`CREATE DATABASE "${sourceDatabase}"`);
    sourceCreated = true;
    const source = new Pool({ connectionString: sourceUrl, max: 1 });
    const propertyId = randomUUID();
    const mediaId = randomUUID();
    const listingId = randomUUID();
    const storageKey = `${propertyId}/${mediaId}.jpg`;
    const bytes = Buffer.from("content-studio-restore-drill-image-bytes");
    const sha256 = createHash("sha256").update(bytes).digest("hex");

    try {
      // Minimal final-shape table for the media metadata contract. The drill
      // validates the database+filesystem backup pair without touching app data.
      await source.query(`
        CREATE TABLE listing_media (
          id uuid PRIMARY KEY,
          listing_id uuid,
          position integer NOT NULL,
          kind text NOT NULL,
          captured_at timestamptz NOT NULL,
          property_id uuid,
          storage_key text,
          width integer,
          height integer,
          quality_score double precision,
          brightness_score double precision,
          clutter_score double precision,
          original_name text,
          mime_type text,
          byte_size bigint,
          sha256 text,
          is_cover boolean NOT NULL DEFAULT false
        )
      `);
      await mkdir(sourceMediaDir, { recursive: true });
      const sourceStorage = new LocalMediaStorage(sourceMediaDir);
      await sourceStorage.write(storageKey, bytes);
      await source.query(
        `INSERT INTO listing_media
          (id, listing_id, position, kind, captured_at, property_id, storage_key,
           original_name, mime_type, byte_size, sha256, is_cover)
         VALUES ($1,$2,0,'photo',now(),$3,$4,'restore-drill.jpg','image/jpeg',$5,$6,true)`,
        [mediaId, listingId, propertyId, storageKey, bytes.length, sha256],
      );
    } finally {
      await source.end();
    }

    // Create paired backups, then remove the source media copy to prove that
    // the restored copy—not the original—is used by the integrity check.
    await run("pg_dump", ["--format=custom", "--no-owner", "--no-acl", "--file", dumpPath, "--dbname", sourceUrl]);
    await cp(sourceMediaDir, backupMediaDir, { recursive: true });
    await rm(sourceMediaDir, { recursive: true, force: true });

    await admin.query(`CREATE DATABASE "${restoredDatabase}"`);
    targetCreated = true;
    await run("pg_restore", ["--exit-on-error", "--no-owner", "--no-acl", "--dbname", restoredUrl, dumpPath]);
    await cp(backupMediaDir, restoredMediaDir, { recursive: true });

    const restored = new Pool({ connectionString: restoredUrl, max: 1 });
    try {
      const result = await restored.query<{ storage_key: string; sha256: string; byte_size: string }>(
        "SELECT storage_key, sha256, byte_size FROM listing_media WHERE id = $1",
        [mediaId],
      );
      if (result.rowCount !== 1) throw new Error("Restored database row is missing");
      const row = result.rows[0]!;
      if (row.storage_key !== storageKey || row.sha256 !== sha256 || Number(row.byte_size) !== bytes.length) {
        throw new Error("Restored media metadata does not match the backup manifest");
      }

      const restoredStorage = new LocalMediaStorage(restoredMediaDir);
      const restoredBytes = await restoredStorage.read(row.storage_key);
      if (!restoredBytes.equals(bytes)) throw new Error("Restored media bytes do not match the original");
      const report = await restoredStorage.reconcile(new Set([row.storage_key]));
      if (report.missingFiles.length || report.errors.length || report.deletedOrphans.length || report.deletedTemporaryFiles.length) {
        throw new Error(`Restored media reconciliation failed: ${JSON.stringify(report)}`);
      }
      process.stdout.write(JSON.stringify({
        status: "success",
        databaseRestore: "verified",
        mediaRestore: "verified",
        metadataRows: result.rowCount,
        mediaBytes: restoredBytes.length,
        reconciliation: report,
      }, null, 2) + "\n");
    } finally {
      await restored.end();
    }
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS "${restoredDatabase}"`).catch(() => undefined);
    await admin.query(`DROP DATABASE IF EXISTS "${sourceDatabase}"`).catch(() => undefined);
    await admin.end();
    await rm(workDir, { recursive: true, force: true });
    // These flags are intentionally retained for debugging and future hardening.
    void sourceCreated;
    void targetCreated;
  }
}

main().catch((error) => {
  process.stderr.write((error instanceof Error ? error.message : "Restore drill failed") + "\n");
  process.exitCode = 1;
});
