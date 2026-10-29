import assert from "node:assert/strict";
import test from "node:test";
import { detectAnomalies } from "../src/application/analytics/anomalies.js";

function window(id: string, views: number, contacts: number, impressions = 100): any {
  return {
    id, listingId: "listing-1", from: id, to: id + "z",
    impressions, views, contacts, spendKopecks: 1000,
    source: "avito", capturedAt: id,
  };
}

test("detects a material view drop against a recent baseline", () => {
  const baseline = [window("1", 50, 5), window("2", 52, 5), window("3", 48, 4)];
  const signals = detectAnomalies(window("4", 30, 4), baseline);
  const viewDrop = signals.find((signal) => signal.metric === "views");
  assert.equal(viewDrop?.direction, "DROP");
  assert.equal(viewDrop?.severity, "MEDIUM");
});

test("does not create anomalies when history is insufficient", () => {
  const signals = detectAnomalies(window("2", 30, 4), [window("1", 50, 5)], { minSamples: 3 });
  assert.deepEqual(signals, []);
});

test("detects a material spend spike", () => {
  const baseline = [window("1", 10, 1), window("2", 11, 1), window("3", 9, 1)];
  const current = { ...window("4", 10, 1), spendKopecks: 2000 };
  const signals = detectAnomalies(current, baseline);
  const spend = signals.find((signal) => signal.metric === "spendKopecks");
  assert.equal(spend?.direction, "SPIKE");
  assert.equal(spend?.severity, "HIGH");
});
