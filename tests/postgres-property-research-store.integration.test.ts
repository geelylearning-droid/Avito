import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import test from "node:test";
import { PostgresPropertyResearchStore } from "../src/infrastructure/db/postgres-property-research-store.js";

const { Pool } = pg;
const connectionString = process.env.TEST_DATABASE_URL?.trim();

test("PostgreSQL serializes concurrent intake starts and recovers abandoned runs", {
  skip: !connectionString,
  timeout: 30_000,
}, async () => {
  const schema = `research_it_${randomUUID().replace(/-/g, "")}`;
  const admin = new Pool({ connectionString, max: 1 });
  let scoped: InstanceType<typeof Pool> | undefined;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    scoped = new Pool({
      connectionString,
      max: 4,
      options: `-c search_path=${schema}`,
    });
    const migration = await readFile(
      new URL("../migrations/0060_property_research_cache_and_runs.sql", import.meta.url),
      "utf8",
    );
    await scoped.query(migration);
    await scoped.query(`
      CREATE TABLE property_passport_versions (
        version_id text PRIMARY KEY
      )
    `);

    const storeA = new PostgresPropertyResearchStore(scoped);
    const storeB = new PostgresPropertyResearchStore(scoped);
    const makeRun = (runId: string) => ({
      runId,
      inputKind: "PUBLIC_URL" as const,
      inputValue: "https://developer.example.org/project",
      status: "RUNNING" as const,
      checkpoint: { phase: "STARTED" },
      sourceCount: 0,
      fetchCount: 0,
      cacheHitCount: 0,
    });
    const cutoff = new Date(Date.now() - 120_000);
    const [first, second] = await Promise.all([
      storeA.startOrClaimRun(makeRun("integration-run-a"), cutoff),
      storeB.startOrClaimRun(makeRun("integration-run-b"), cutoff),
    ]);
    assert.deepEqual(
      [first.disposition, second.disposition].sort(),
      ["IN_PROGRESS", "STARTED"],
    );
    const started = first.disposition === "STARTED" ? first : second;
    const inProgress = first.disposition === "IN_PROGRESS" ? first : second;
    assert.equal(inProgress.run.runId, started.run.runId);

    await scoped.query(
      "UPDATE property_research_runs SET updated_at=$2 WHERE run_id=$1",
      [started.run.runId, new Date(Date.now() - 10 * 60_000)],
    );
    const recovered = await storeA.startOrClaimRun(makeRun("integration-run-c"), cutoff);
    assert.equal(recovered.disposition, "RECOVERED");
    assert.equal(recovered.run.runId, started.run.runId);

    await scoped.query(
      "INSERT INTO property_passport_versions(version_id) VALUES ($1)",
      ["integration-version-1"],
    );
    assert.equal(await storeB.hasPassportVersion("integration-version-1"), true);
    assert.equal(await storeB.hasPassportVersion("missing-version"), false);

    await storeA.saveRun({
      ...recovered.run,
      status: "COMPLETED",
      checkpoint: { phase: "PASSPORT_DRAFT_SAVED", versionId: "integration-version-1" },
    });
    const completed = await storeB.loadRun(started.run.runId);
    assert.equal(completed?.status, "COMPLETED");
    assert.equal(completed?.checkpoint.versionId, "integration-version-1");
  } finally {
    await scoped?.end();
    await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.end();
  }
});
