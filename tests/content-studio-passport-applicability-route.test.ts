import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");

test("passport applicability endpoint remains behind the global Basic Auth gate", () => {
  const authGate = source.indexOf("if (authConfigured && !isValidBasicAuth");
  const route = source.indexOf("const passportApplicabilityMatch");
  assert.ok(authGate >= 0 && route > authGate, "the auth gate must run before the applicability endpoint");
});
test("applicability endpoint enforces optimistic versioning and persists through the application service", () => {
  const route = source.slice(source.indexOf("const passportApplicabilityMatch"), source.indexOf("const passportVersionsMatch"));
  assert.ok(route.includes("raw.expectedVersion"), "the request must include the expected version");
  assert.ok(route.includes('sendJson(res, 409'), "stale or concurrent writes must return HTTP 409");
  assert.ok(route.includes("persistPassportApplicabilityDecision"), "writes must use the versioned application service");
  assert.ok(route.includes("new PostgresPropertyPassportStore(pool)"), "writes must use the existing append-only passport store");
});
