import assert from "node:assert/strict";
import test from "node:test";
import type { PlatformMetricWindow } from "../src/domain/model.js";
import { buildFunnel } from "../src/application/analytics/funnel.js";

function window(input: Partial<PlatformMetricWindow> & Pick<PlatformMetricWindow, "id" | "source">): PlatformMetricWindow {
  return {
    id: input.id,
    listingId: "listing-1",
    from: "2026-10-01T00:00:00.000Z",
    to: "2026-10-02T00:00:00.000Z",
    capturedAt: "2026-10-02T01:00:00.000Z",
    ...input,
  };
}

test("same-period observations from different sources are not added together", () => {
  const result = buildFunnel("listing-1", [
    window({ id: "avito", source: "avito", impressions: 100, views: 20, contacts: 4, spendKopecks: 500 }),
    window({ id: "crm", source: "crm", impressions: 100, views: 20, contacts: 4, spendKopecks: 500, qualifiedLeads: 2, revenueKopecks: 9000 }),
  ], []);

  assert.equal(result.impressions, 100);
  assert.equal(result.views, 20);
  assert.equal(result.contacts, 4);
  assert.equal(result.spendKopecks, 500);
  assert.equal(result.qualifiedLeads, 2);
  assert.equal(result.revenueKopecks, 9000);
});

test("CRM events override metric-window lead counts", () => {
  const result = buildFunnel("listing-1", [
    window({ id: "crm", source: "crm", qualifiedLeads: 8, revenueKopecks: 10000 }),
  ], [{
    id: "lead-1", listingId: "listing-1", propertyId: "property-1",
    personKey: "person-1", stage: "QUALIFIED", occurredAt: "2026-10-01T12:00:00.000Z", source: "crm",
  }]);

  assert.equal(result.qualifiedLeads, 1);
});

test("overlapping windows from the same source remain invalid", () => {
  assert.throws(() => buildFunnel("listing-1", [
    window({ id: "one", source: "avito", impressions: 100 }),
    window({ id: "two", source: "avito", from: "2026-10-01T12:00:00.000Z", to: "2026-10-03T00:00:00.000Z", impressions: 120 }),
  ], []), /Overlapping metric windows/);
});
