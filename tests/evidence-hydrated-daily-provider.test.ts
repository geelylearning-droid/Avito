import assert from "node:assert/strict";
import test from "node:test";
import { EvidenceHydratedDailyAgentDataProvider } from "../src/application/agent/evidence-hydrated-daily-provider.js";

test("reuses lead events already loaded by the base provider", async () => {
  let leadQueries = 0;
  const lead = {
    id: "lead-1", listingId: "listing-1", propertyId: "property-1",
    personKey: "person-1", stage: "QUALIFIED" as const,
    occurredAt: "2026-10-20T12:00:00.000Z", source: "crm" as const,
  };
  const base = {
    async loadDataset() {
      return { items: [], properties: [], windows: [], leads: [lead] };
    },
  };
  const evidence = {
    async loadLeads() {
      leadQueries += 1;
      return [];
    },
    async loadFacts() {
      return [];
    },
  };
  const provider = new EvidenceHydratedDailyAgentDataProvider(base as never, evidence as never);

  const dataset = await provider.loadDataset({
    from: "2026-10-15T00:00:00.000Z",
    to: "2026-10-29T00:00:00.000Z",
    capturedAt: "2026-10-29T00:00:00.000Z",
  });

  assert.deepEqual(dataset.leads, [lead]);
  assert.equal(leadQueries, 0);
});

test("loads lead events through the evidence provider when the base has none", async () => {
  let leadQueries = 0;
  const lead = {
    id: "lead-2", listingId: "listing-2", personKey: "person-2",
    stage: "VIEWING" as const, occurredAt: "2026-10-20T12:00:00.000Z",
    source: "crm" as const,
  };
  const base = {
    async loadDataset() {
      return { items: [], properties: [], windows: [], leads: [] };
    },
  };
  const evidence = {
    async loadLeads() {
      leadQueries += 1;
      return [lead];
    },
    async loadFacts() {
      return [];
    },
  };
  const provider = new EvidenceHydratedDailyAgentDataProvider(base as never, evidence as never);

  const dataset = await provider.loadDataset({
    from: "2026-10-15T00:00:00.000Z",
    to: "2026-10-29T00:00:00.000Z",
    capturedAt: "2026-10-29T00:00:00.000Z",
  });

  assert.deepEqual(dataset.leads, [lead]);
  assert.equal(leadQueries, 1);
});
