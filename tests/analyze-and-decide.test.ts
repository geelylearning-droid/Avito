import assert from "node:assert/strict";
import test from "node:test";
import { analyzeAndDecide } from "../src/application/decisions/analyze-and-decide.js";

const property = (id:string, price:number) => ({
  id, complex:"ЖК Тест", propertyType:"apartment", rooms:2, areaM2:60, priceKopecks:price,
  status:"AVAILABLE", features:[], advantages:[], disadvantages:[], infrastructureFacts:[],
  transportFacts:[], targetAudiences:[], provenance:{}, createdAt:"2026-10-01", updatedAt:"2026-10-01",
});

const listing = (id:string, propertyId:string) => ({
  id, propertyId, platform:"avito", state:"ACTIVE", autonomyLevel:"L1",
  createdAt:"2026-10-01", updatedAt:"2026-10-01",
});

test("weakest cohort gap becomes recommendation-only decision", () => {
  const target:any = listing("l1","p1");
  const peer:any = listing("l2","p2");
  const windows:any[] = [
    {id:"w1",listingId:"l1",from:"2026-10-01",to:"2026-10-02",impressions:1000,views:50,contacts:10,source:"avito",capturedAt:"2026-10-03"},
    {id:"w2",listingId:"l2",from:"2026-10-01",to:"2026-10-02",impressions:1000,views:150,contacts:30,source:"avito",capturedAt:"2026-10-03"},
  ];
  const result = analyzeAndDecide({
    target, listings:[target,peer], properties:[property("p1",1_050_000_000),property("p2",1_090_000_000)] as any,
    windows, leads:[], createdAt:"2026-10-29T12:00:00Z",
  });
  assert.ok(result.decision);
  assert.equal(result.decision?.autonomyLevel,"L1");
  assert.equal(result.decision?.recommendedAction.mutationAllowed,false);
  assert.equal(result.decision?.evidence[0]?.kind,"cohort_funnel_gap");
});

test("no comparable cohort produces no decision", () => {
  const target:any = listing("l1","p1");
  const result = analyzeAndDecide({
    target, listings:[target], properties:[property("p1",1_050_000_000)] as any,
    windows:[], leads:[], createdAt:"2026-10-29T12:00:00Z",
  });
  assert.equal(result.decision,undefined);
});
