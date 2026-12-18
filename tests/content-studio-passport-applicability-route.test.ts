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

test("normalized fact registry endpoint is authenticated, read-only and validates filters", () => {
  const authGate = source.indexOf("if (authConfigured && !isValidBasicAuth");
  const route = source.indexOf("const passportFactsMatch");
  const end = source.indexOf("const passportVersionsMatch", route);
  const body = source.slice(route, end);
  assert.ok(route > authGate, "fact registry must remain behind Basic Auth");
  assert.ok(body.includes('req.method === "GET"'), "fact registry is read-only");
  assert.ok(body.includes("passportFactsUrl.pathname"), "query filters must not prevent route matching");
  assert.ok(body.includes("listNormalizedFacts"), "route must query the normalized PostgreSQL projection");
  assert.ok(body.includes("allowedStatuses"), "route must validate status filters");
  assert.ok(body.includes("rawLimit > 100"), "route must cap page size");
  assert.ok(body.includes("PASSPORT_FACT_REGISTRY_NOT_READY"), "missing migration must return an explicit setup response");
});

test("Content Studio can reopen a saved passport and restore its fact review queue", () => {
  assert.ok(source.includes('id="passport-open-id"'), "operator must be able to enter a saved passport ID");
  assert.ok(source.includes('id="passport-open"'), "operator must have an explicit open action");
  assert.ok(source.includes('fetch("/api/property-passport/"+encodeURIComponent(passportId)'), "saved passport must be loaded from the authenticated latest-snapshot API");
  assert.ok(source.includes("passportRenderReviewCards(data.passport.facts||[])"), "reopened snapshots must restore the manager review queue");
  assert.ok(source.includes("await passportRefreshFactRegistry()"), "reopened passports must refresh the normalized read view");
});
