import assert from "node:assert/strict";
import test from "node:test";
import { isMigrationFile } from "../src/infrastructure/db/migration-file-filter.js";

test("migration file filter accepts numbered SQL migrations", () => {
  for (const filename of [
    "0001_initial.sql",
    "0015_agent_run_history.sql",
    "0053_description_experiment_audit_history.sql",
    "0054_metric_source_artifacts.sql",
    "999_add_outcome_learning_eligible.sql",
  ]) {
    assert.equal(isMigrationFile(filename), true, filename);
  }
});

test("migration file filter rejects non-migration files", () => {
  for (const filename of [
    ".gitkeep",
    "README.md",
    "schema.sql",
    "notes-0001.sql",
    "0015_agent_run_history.ts",
  ]) {
    assert.equal(isMigrationFile(filename), false, filename);
  }
});
