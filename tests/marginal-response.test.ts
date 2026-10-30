import assert from "node:assert/strict";
import test from "node:test";
import { authorizeCausalResponseModel, buildMarginalResponseModel } from "../src/application/promotion/marginal-response.js";

const points = [
  { listingId: "listing-1", spendKopecks: 10000, impressions: 1000, observedAt: "2026-10-01T00:00:00Z", source: "AVITO" as const },
  { listingId: "listing-1", spendKopecks: 20000, impressions: 1800, observedAt: "2026-10-02T00:00:00Z", source: "AVITO" as const },
  { listingId: "listing-1", spendKopecks: 30000, impressions: 2400, observedAt: "2026-10-03T00:00:00Z", source: "AVITO" as const },
];

test("builds a diminishing observational response curve", () => {
  const model = buildMarginalResponseModel("listing-1", points);
  assert.equal(model.status, "OBSERVATIONAL_HYPOTHESIS");
  assert.equal(model.causalEligible, false);
  assert.equal(model.diminishingReturns, true);
  assert.equal(model.segments.length, 2);
  assert.equal(model.segments[0]!.impressionsPerRuble, 8);
  assert.equal(model.segments[1]!.impressionsPerRuble, 6);
});

test("does not infer causality without a validated experiment", () => {
  const model = buildMarginalResponseModel("listing-1", points);
  const authorized = authorizeCausalResponseModel(model, {
    experimentId: "exp-1",
    experimentStatus: "VALIDATED",
    confidence: "HIGH",
    causalEligible: true,
    minimumPoints: 3,
    validatedAt: "2026-10-20T00:00:00Z",
  });
  assert.equal(authorized.status, "CAUSAL_READY");
  assert.equal(authorized.causalEligible, true);
});

test("requires a high-confidence validated experiment", () => {
  const model = buildMarginalResponseModel("listing-1", points);
  const authorized = authorizeCausalResponseModel(model, {
    experimentId: "exp-1",
    experimentStatus: "VALIDATED",
    confidence: "HIGH",
    causalEligible: true,
    minimumPoints: 4,
    validatedAt: "2026-10-20T00:00:00Z",
  });
  assert.equal(authorized.status, "OBSERVATIONAL_HYPOTHESIS");
  assert.equal(authorized.causalEligible, false);
});

test("requires three distinct spend levels", () => {
  const model = buildMarginalResponseModel("listing-1", points.slice(0, 2));
  assert.equal(model.status, "INSUFFICIENT_DATA");
  assert.equal(model.segments.length, 0);
});

test("rejects invalid or non-increasing impression deltas from the curve", () => {
  const model = buildMarginalResponseModel("listing-1", [
    points[0]!,
    { ...points[1]!, impressions: 900 },
    points[2]!,
  ]);
  assert.equal(model.status, "INSUFFICIENT_DATA");
  assert.equal(model.causalEligible, false);
});
