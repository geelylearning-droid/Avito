import assert from "node:assert/strict";
import test from "node:test";
import { ratios } from "../src/application/analytics/metrics.js";
import type { PlatformMetricWindow } from "../src/domain/model.js";

function metric(overrides: Partial<PlatformMetricWindow>): PlatformMetricWindow {
  return {
    id: "m1",
    listingId: "l1",
    from: "2026-10-01T00:00:00Z",
    to: "2026-10-02T00:00:00Z",
    source: "avito",
    capturedAt: "2026-10-02T00:01:00Z",
    ...overrides,
  };
}

test("computes contact metrics only from known values", () => {
  const result = ratios(metric({
    impressions: 1000,
    views: 100,
    contacts: 5,
    spendKopecks: 25000,
  }));

  assert.equal(result.viewRate, 0.1);
  assert.equal(result.contactConversion, 0.05);
  assert.equal(result.costPerContactKopecks, 5000);
  assert.equal(result.costPerQualifiedLeadKopecks, undefined);
});

test("unknown qualified leads never become zero", () => {
  const result = ratios(metric({ spendKopecks: 25000 }));
  assert.equal(result.costPerQualifiedLeadKopecks, undefined);
});

test("zero denominator produces unknown ratio", () => {
  const result = ratios(metric({ views: 0, contacts: 0, spendKopecks: 10000 }));
  assert.equal(result.contactConversion, undefined);
  assert.equal(result.costPerContactKopecks, undefined);
});
