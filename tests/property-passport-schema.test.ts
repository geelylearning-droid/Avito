import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const schema = JSON.parse(readFileSync(new URL("../schemas/property-passport.schema.json", import.meta.url), "utf8")) as {
  $schema: string;
  properties: Record<string, unknown>;
  $defs: Record<string, { [key: string]: unknown }>;
};

test("property passport JSON Schema is versioned and covers all canonical collections", () => {
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.deepEqual(
    Object.keys(schema.properties).sort(),
    ["schemaVersion", "passportId", "createdAt", "complex", "buildings", "lots", "sources", "artifacts", "evidence", "facts", "applicability", "media"].sort(),
  );
});

test("schema requires exactly one public URL or internal artifact reference", () => {
  const artifact = schema.$defs.artifact!;
  assert.equal(Array.isArray(artifact.oneOf), true);
  assert.equal((artifact.oneOf as unknown[]).length, 2);
});

test("schema defines explicit finite applicability with reviewer and evidence", () => {
  const applicability = schema.$defs.applicability!;
  assert.deepEqual(applicability.required, [
    "id", "factId", "targetScope", "targetSubjectIds", "evidenceId",
    "rationale", "reviewedBy", "reviewedAt",
  ]);
  assert.equal(applicability.additionalProperties, false);
  assert.ok(applicability.properties);
});

test("schema preserves UNKNOWN fact semantics without a normalized value", () => {
  const fact = schema.$defs.fact!;
  const allOf = fact.allOf as Array<{ if?: unknown; then?: unknown; else?: unknown }>;
  assert.equal(allOf.length, 2);
  assert.ok(allOf[0]?.if);
  assert.ok(allOf[0]?.then);
  assert.ok(allOf[0]?.else);
  assert.ok(allOf[1]?.if);
  assert.ok(allOf[1]?.then);
});
