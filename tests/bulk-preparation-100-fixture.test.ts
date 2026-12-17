import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  fingerprintBulkHeaders,
  mapBulkRows,
  validateBulkFieldMapping,
} from "../src/application/bulk-publication/field-mapping.js";
import { parseBulkCsv } from "../src/application/bulk-publication/csv-import.js";

const root = new URL("./fixtures/bulk-preparation-100/", import.meta.url);
const read = async (name: string) => readFile(fileURLToPath(new URL(name, root)), "utf8");
const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");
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

test("100-row fixture files match their immutable SHA-256 manifest", async () => {
  const manifest = JSON.parse(await read("fixture-manifest.json")) as {
    schema: string; synthetic: boolean; counts: { inputRows: number; baselineValid: number; edgeFault: number; orchestrationScenarios: number };
    snapshotSha256: string; files: Array<{ path: string; sizeBytes: number; sha256: string }>;
  };
  assert.equal(manifest.schema, "content-studio.bulk-preparation-fixture-manifest.v1");
  assert.equal(manifest.synthetic, true);
  assert.deepEqual(manifest.counts, { inputRows: 100, baselineValid: 60, edgeFault: 40, orchestrationScenarios: manifest.counts.edgeFault ? manifest.counts.orchestrationScenarios : 0 });
  for (const file of manifest.files) {
    const content = await read(file.path);
    assert.equal(Buffer.byteLength(content, "utf8"), file.sizeBytes, file.path + " byte length");
    assert.equal(sha256(content), file.sha256, file.path + " SHA-256");
  }
  const snapshot = JSON.parse(await read("mapping-snapshot.json")) as {
    snapshotSha256: string; snapshotMaterial: unknown; sourceNamespace: string;
  };
  assert.equal(snapshot.snapshotSha256, sha256(stableJson(snapshot.snapshotMaterial)));
  assert.equal(snapshot.snapshotSha256, manifest.snapshotSha256);
  const template = JSON.parse(await read("mapping-template.json")) as {
    definition: unknown; sourceHeaders: string[]; definitionSha256: string;
  };
  assert.equal(template.definitionSha256, sha256(stableJson(template.definition) + "\n" + stableJson(template.sourceHeaders)));
});

test("CSV has exactly 100 input rows and keeps namespace and oracle data out of production columns", async () => {
  const csv = await read("fixture.csv");
  const parsed = parseBulkCsv(csv);
  assert.equal(parsed.rows.length, 100);
  assert.equal(parsed.headers.includes("source_namespace"), false);
  assert.equal(parsed.headers.includes("expected_final_disposition"), false);
  assert.equal(parsed.headers.includes("expected_reason_code"), false);
  assert.ok(parsed.headers.includes("test_case_id"));
  assert.ok(parsed.headers.includes("fault_injection_key"));
  const ids = parsed.rows.map((row) => row.values.test_case_id);
  assert.equal(new Set(ids).size, 100);
  assert.equal(ids[0], "CASE-001");
  assert.equal(ids[99], "CASE-100");
  assert.ok(parsed.rows[96]?.issues.some((issue) => issue.code === "cell_too_long"));
});

test("Notion mapping fixture validates and produces the expected safe mapping boundary", async () => {
  const csv = parseBulkCsv(await read("fixture.csv"));
  const template = JSON.parse(await read("mapping-template.json")) as {
    definition: Parameters<typeof validateBulkFieldMapping>[0];
    sourceHeaders: string[];
    sourceNamespace: string;
  };
  assert.equal(fingerprintBulkHeaders(csv.headers), template.definition.headerFingerprint);
  assert.deepEqual(validateBulkFieldMapping(template.definition, csv.headers), []);
  const mapped = mapBulkRows(csv.rows, csv.headers, template.definition);
  assert.equal(mapped.length, 100);
  assert.ok(mapped.slice(0, 60).every((row) => row.readiness === "NEEDS_REVIEW"));
  assert.ok(mapped.slice(60, 64).every((row) => row.readiness === "BLOCKED"));
  assert.ok(mapped.slice(64, 68).every((row) => row.readiness === "BLOCKED"));
  assert.equal(mapped[82]?.readiness, "BLOCKED", "unsupported property type blocks during mapping");
  assert.equal(mapped[96]?.readiness, "BLOCKED", "malformed over-limit cell is isolated");
  assert.ok(mapped.every((row) => !("fault_injection_key" in row.fields)));
  assert.ok(mapped.every((row) => !("test_case_id" in row.fields)));
});

test("expected outcomes and orchestration scenarios cover the same 100 deterministic case IDs", async () => {
  const csv = parseBulkCsv(await read("fixture.csv"));
  const outcomes = JSON.parse(await read("expected-outcomes.json")) as {
    inputRows: number; baselineValidRows: number; edgeFaultRows: number;
    rows: Array<{ testCaseId: string; group: string }>;
  };
  const orchestration = JSON.parse(await read("orchestration-scenarios.json")) as {
    scenarios: Array<{ scenarioId: string; testCaseIds: string[]; steps: Array<{ action: string }> }>;
  };
  const inputIds = csv.rows.map((row) => row.values.test_case_id).sort();
  const outcomeIds = outcomes.rows.map((row) => row.testCaseId).sort();
  assert.equal(outcomes.inputRows, 100);
  assert.equal(outcomes.baselineValidRows, 60);
  assert.equal(outcomes.edgeFaultRows, 40);
  assert.deepEqual(outcomeIds, inputIds);
  assert.equal(new Set(orchestration.scenarios.map((scenario) => scenario.scenarioId)).size, orchestration.scenarios.length);
  const inputSet = new Set(inputIds);
  for (const scenario of orchestration.scenarios) {
    assert.ok(scenario.steps.length > 0, scenario.scenarioId + " has steps");
    for (const id of scenario.testCaseIds) assert.ok(inputSet.has(id), scenario.scenarioId + " references " + id);
  }
  const baseline = outcomes.rows.filter((row) => row.group === "baseline_valid");
  assert.equal(baseline.length, 60);
  assert.equal(outcomes.rows.length - baseline.length, 40);
});
