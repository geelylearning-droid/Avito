import assert from "node:assert/strict";
import test from "node:test";
import { proposeStrategyContent } from "../src/application/decisions/strategy-content-proposal.js";
import type { CopywriterModel } from "../src/application/content/ai-copywriter.js";

test("does not request a copy proposal when no usable verified property facts exist", async () => {
  let modelCalled = false;
  const model: CopywriterModel = {
    async generate() {
      modelCalled = true;
      throw new Error("copywriter must not be called without facts");
    },
  };

  const proposal = await proposeStrategyContent({
    model,
    strategy: { primaryLevers: ["TITLE"], stage: "IMPRESSION_TO_VIEW", nextAction: "Review title" } as never,
    decision: { listingId: "listing-1" } as never,
    property: { id: "property-1" } as never,
    current: {
      id: "content-1", propertyId: "property-1", listingId: "listing-1",
      title: "Квартира", description: "Текущий текст", sellingPoints: [], claims: [],
      complianceStatus: "PASSED", createdAt: "2026-10-29T00:00:00.000Z",
    },
    facts: [],
  });

  assert.equal(proposal, undefined);
  assert.equal(modelCalled, false);
});
