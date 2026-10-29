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


test("learned preferred factor overrides the static strategy factor without changing two fields", async () => {
  const model: CopywriterModel = {
    async generate() {
      return [{
        angle: "FACT_FIRST",
        title: "2-комн. квартира",
        description: "Площадь 60 м².",
        usedFactKeys: ["areaM2"],
      }];
    },
  };
  const proposal = await proposeStrategyContent({
    model,
    strategy: { primaryLevers: ["OFFER"], stage: "VIEW_TO_CONTACT", nextAction: "Review offer" } as never,
    decision: { listingId: "listing-1" } as never,
    property: {
      id:"property-1", propertyType:"apartment", status:"AVAILABLE", features:[], advantages:[],
      disadvantages:[], infrastructureFacts:[], transportFacts:[], targetAudiences:[], provenance:{},
      createdAt:"2026-10-29T00:00:00Z", updatedAt:"2026-10-29T00:00:00Z",
    } as never,
    current: {
      id:"content-1", propertyId:"property-1", listingId:"listing-1",
      title:"Старая квартира", description:"Старое описание", sellingPoints:[], claims:[],
      complianceStatus:"PASSED", createdAt:"2026-10-29T00:00:00Z",
    },
    facts:[{ key:"areaM2", value:60, provenance:{ source:"crm", observedAt:"2026-10-29T00:00:00Z" } }],
    preferredFactor:"TITLE",
  });

  assert.equal(proposal?.experimentFactor, "TITLE");
  assert.equal(proposal?.treatment.description, "Старое описание");
  assert.notEqual(proposal?.treatment.title, "Старая квартира");
});
