import assert from "node:assert/strict";
import test from "node:test";
import { optimizePortfolio, type PortfolioListingInput } from "../src/application/agent/portfolio-optimizer.js";

function item(id: string): PortfolioListingInput {
  return {
    listing: {
      id, propertyId: `property-${id}`, platform: "avito", state: "ACTIVE",
      autonomyLevel: "L1", createdAt: "2026-10-01T00:00:00.000Z", updatedAt: "2026-10-01T00:00:00.000Z",
    },
    currentContent: {
      id: `content-${id}`, propertyId: `property-${id}`, listingId: id,
      title: "Квартира", description: "Описание", sellingPoints: [], claims: [],
      complianceStatus: "PASSED", createdAt: "2026-10-01T00:00:00.000Z",
    },
    facts: [],
  };
}

const common = {
  properties: ["one", "two", "three"].map((id) => ({
    id: `property-${id}`, propertyType: "apartment", status: "AVAILABLE" as const,
    features: [], advantages: [], disadvantages: [], infrastructureFacts: [], transportFacts: [],
    targetAudiences: [], provenance: {}, createdAt: "2026-10-01T00:00:00.000Z", updatedAt: "2026-10-01T00:00:00.000Z",
  })),
  windows: [],
  leads: [],
  copywriter: {} as never,
  createdAt: "2026-10-29T12:00:00.000Z",
  baselineFrom: "2026-10-15T12:00:00.000Z",
  baselineTo: "2026-10-29T12:00:00.000Z",
  testFrom: "2026-10-29T12:00:00.000Z",
  testTo: "2026-11-05T12:00:00.000Z",
};

test("analysisLimit caps listings analyzed, not just the action queue", async () => {
  const result = await optimizePortfolio({
    ...common,
    items: [item("one"), item("two"), item("three")],
    analysisLimit: 1,
  });
  assert.equal(result.analyzed, 1);
  assert.equal(result.observing.length, 1);
});

test("without analysisLimit, all supplied listings are analyzed", async () => {
  const result = await optimizePortfolio({
    ...common,
    items: [item("one"), item("two"), item("three")],
  });
  assert.equal(result.analyzed, 3);
  assert.equal(result.observing.length, 3);
});


test("one invalid listing does not abort analysis of the rest of the portfolio", async () => {
  const result = await optimizePortfolio({
    ...common,
    items: [item("one"), item("missing-property"), item("three")],
  });
  assert.equal(result.analyzed, 2);
  assert.equal(result.failed, 1);
  assert.deepEqual(result.failures, [{
    listingId: "missing-property",
    propertyId: "property-missing-property",
    reason: "Listing analysis failed; inspect source data and runtime logs.",
  }]);
  assert.equal(result.observing.length, 2);
});
