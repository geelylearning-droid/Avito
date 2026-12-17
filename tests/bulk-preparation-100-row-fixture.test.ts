import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { parseBulkCsv } from "../src/application/bulk-publication/csv-import.js";
import { mapBulkRows, type BulkFieldMappingDefinition } from "../src/application/bulk-publication/field-mapping.js";

const fixtureDirectory = new URL("./fixtures/bulk-preparation-100/", import.meta.url);
async function fixtureFile(name: string): Promise<string> {
  return readFile(new URL(name, fixtureDirectory), "utf8");
}
function stableJson(value: unknown): string {
  const canonical = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(canonical);
    if (input && typeof input === "object") {
      const record = input as Record<string, unknown>;
      return Object.fromEntries(Object.keys(record).sort().map((key) => [key, canonical(record[key])]));
    }
    return input;
  };
  return JSON.stringify(canonical(value));
}

test("100-row bulk-preparation fixture is deterministic, integrity-checked and excludes oracle fields from mapped facts", async () => {
  const [csv, templateText, snapshotText, outcomesText, scenariosText, manifestText, readmeText] = await Promise.all([
    fixtureFile("fixture.csv"),
    fixtureFile("mapping-template.json"),
    fixtureFile("mapping-snapshot.json"),
    fixtureFile("expected-outcomes.json"),
    fixtureFile("orchestration-scenarios.json"),
    fixtureFile("fixture-manifest.json"),\n    fixtureFile("README.md"),
  ]);
  const manifest = JSON.parse(manifestText) as { fixtureId: string; rowCount: number; sourceNamespace: string; headerFingerprint: string; snapshotSha256: string; sha256: Record<string, string> };
  const integrityInputs: Record<string, string> = {
    "fixture.csv": csv,
    "mapping-template.json": templateText,
    "mapping-snapshot.json": snapshotText,
    "expected-outcomes.json": outcomesText,
    "orchestration-scenarios.json": scenariosText,\n    "README.md": readmeText,
  };
  for (const [name, content] of Object.entries(integrityInputs)) {
    assert.equal(createHash("sha256").update(content, "utf8").digest("hex"), manifest.sha256[name], name + " SHA-256");
  }

  const template = JSON.parse(templateText) as BulkFieldMappingDefinition;
  const snapshot = JSON.parse(snapshotText) as { immutable: boolean; sourceNamespace: string; definition: BulkFieldMappingDefinition; snapshotSha256: string; snapshotMaterial: unknown };
  const outcomes = JSON.parse(outcomesText) as { fixtureId: string; rowCount: number; groupCounts: Record<string, number>; rows: Array<{ test_case_id: string; expected_mapping_readiness: string; expected_case_group: string }> };
  const orchestration = JSON.parse(scenariosText) as { fixtureId: string; scenarios: Array<{ scenario_id: string; test_case_ids: string[] }> };

  assert.equal(manifest.fixtureId, "bulk-preparation-100-v1");
  assert.equal(manifest.rowCount, 100);
  assert.equal(snapshot.immutable, true);
  assert.equal(snapshot.sourceNamespace, manifest.sourceNamespace);\n  assert.equal(snapshot.snapshotSha256, createHash("sha256").update(stableJson(snapshot.snapshotMaterial), "utf8").digest("hex"));\n  assert.equal(snapshot.snapshotSha256, manifest.snapshotSha256);
  assert.equal(template.sourceNamespace, manifest.sourceNamespace);
  assert.deepEqual(snapshot.definition, template);
  assert.equal(template.headerFingerprint, manifest.headerFingerprint);

  const parsed = parseBulkCsv(csv);
  assert.equal(parsed.rows.length, 100);
  assert.equal(parsed.headers.includes("source_namespace"), false);
  assert.equal(parsed.headers.includes("expected_final_disposition"), false);\n  assert.equal(parsed.headers.some(header => header.startsWith("expected_")), false);

  const mapped = mapBulkRows(parsed.rows, parsed.headers, template);
  assert.equal(mapped.length, 100);
  assert.equal(outcomes.rowCount, 100);
  assert.equal(outcomes.rows.length, 100);
  assert.deepEqual(
    Object.fromEntries([...new Set(outcomes.rows.map(row => row.expected_case_group))].sort().map(group => [
      group,
      outcomes.rows.filter(row => row.expected_case_group === group).length,
    ])),
    outcomes.groupCounts,
  );

  const oracleById = new Map(outcomes.rows.map(row => [row.test_case_id, row] as const));
  const allowedCanonicalFields = new Set(["sourceId", "propertyType", "areaM2", "verifiedPropertyId", "verifiedPassportId", "operatorReviewStatus", "identityStatus", "sourceRevision", "reviewedSourceRevision", "operatorReviewedAt", "operatorReviewer", "agencyRelationship"]);
  for (let index = 0; index < parsed.rows.length; index += 1) {
    const source = parsed.rows[index]!;
    const result = mapped[index]!;
    const caseId = source.values["test_case_id"] ?? "";
    assert.ok(caseId.length > 0, "fixture row is missing test_case_id");
    const oracle = oracleById.get(caseId);
    assert.ok(oracle, "missing oracle for " + caseId);
    assert.equal(result.readiness, oracle.expected_mapping_readiness, caseId);
    for (const key of Object.keys(result.fields)) {
      assert.ok(allowedCanonicalFields.has(key), "test-only or unsupported field leaked into canonical facts: " + key);
    }
  }

  assert.equal(outcomes.groupCounts["baseline"], 60);
  assert.equal(Object.values(outcomes.groupCounts).reduce((sum, count) => sum + count, 0), 100);
  assert.equal(orchestration.scenarios.length, 7);
  const knownIds = new Set(outcomes.rows.map(row => row.test_case_id));
  for (const scenario of orchestration.scenarios) {
    for (const caseId of scenario.test_case_ids) assert.ok(knownIds.has(caseId), scenario.scenario_id + " references unknown case " + caseId);
  }
});
