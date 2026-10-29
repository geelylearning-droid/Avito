import assert from "node:assert/strict";
import test from "node:test";
import { derivePerformance } from "../src/application/analytics/metrics.js";
import type { PlatformMetricWindow } from "../src/domain/model.js";

const base: PlatformMetricWindow = {
  id: "m1",
  listingId: "l1",
  from: "2026-10-01T00:00:00Z",
  to: "2026-10-02T00:00:00Z",
  source: "avito",
  capturedAt: "2026-10-02T00:01:00Z",
};

test("unknown qualified leads keep CPQL unknown", () => {
  const result = derivePerformance({
    ...base,
    contacts: 5,
    spendKopecks: 10000,
  });

  assert.equal(result.costPerContactKopecks, 2000);
  assert.equal(result.cpqlKopecks, undefined);
});

test("zero denominator does not become zero or infinity", () => {
  const result = derivePerformance({
    ...base,
    views: 0,
    contacts: 0,
    spendKopecks: 10000,
  });

  assert.equal(result.contactConversion, undefined);
  assert.equal(result.costPerContactKopecks, undefined);
});
