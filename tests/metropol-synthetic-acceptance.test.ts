import test from "node:test";
import assert from "node:assert/strict";
import { metropolFlat179Fixture as fixture } from "./fixtures/metropol-flat-179.synthetic.js";

test("Metropol flat 179 fixture is explicitly test-only and cannot be publication-ready", () => {
  assert.equal(fixture.mode, "SYNTHETIC_ACCEPTANCE");
  assert.equal(fixture.publicationEligible, false);
  assert.equal(fixture.externalCallsAllowed, false);
  assert.equal(fixture.expectedBehavior.publicationReadiness, "BLOCKED_TEST_DATA");
  assert.equal(fixture.expectedBehavior.allowInternalDraftGeneration, true);
});

test("every synthetic fact remains unverified and has no fabricated source", () => {
  const synthetic = fixture.facts.filter(fact => fact.origin === "SYNTHETIC");
  assert.deepEqual(synthetic.map(fact => fact.key).sort(), [
    "complex.courtyardAccess",
    "unit.finishing",
    "unit.loggiaAreaM2",
    "unit.windowDirection",
  ]);
  assert.ok(synthetic.length > 0);
  for (const fact of synthetic) {
    assert.equal(fact.verificationStatus, "PROVIDED_UNVERIFIED", fact.key);
    assert.equal(fact.sourceUrl, null, fact.key);
  }
  assert.ok(fixture.expectedBehavior.neverPromoteSyntheticFactsToConfirmed);
  assert.ok(fixture.expectedBehavior.neverUseSyntheticFactsAsRealWorldClaims);
});

test("public-source facts retain a source URL and confirmed status", () => {
  const sourced = fixture.facts.filter(fact => fact.origin === "PUBLIC_SOURCE");
  assert.ok(sourced.length > 0);
  for (const fact of sourced) {
    assert.equal(fact.verificationStatus, "CONFIRMED", fact.key);
    assert.match(fact.sourceUrl ?? "", /^https:\/\//, fact.key);
  }
});

test("flat 179 test values are internally consistent", () => {
  const value = (key: string) => fixture.facts.find(fact => fact.key === key)?.value;
  assert.equal(value("unit.section"), 2);
  assert.equal(value("unit.floor"), 8);
  assert.equal(value("unit.areaM2"), 34.8);
  assert.equal(value("unit.priceRub"), 7_395_000);
  assert.equal(value("unit.pricePerM2Rub"), 212_500);
  assert.equal(Math.round(Number(value("unit.areaM2")) * Number(value("unit.pricePerM2Rub"))), value("unit.priceRub"));
  assert.equal(value("building.handoverDate"), "2027-06-30");
});
