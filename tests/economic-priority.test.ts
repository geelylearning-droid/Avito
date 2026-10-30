import assert from "node:assert/strict";
import test from "node:test";
import { estimateEconomicPriority } from "../src/application/decisions/economic-priority.js";
import { rankDecisions } from "../src/application/decisions/rank-decisions.js";

const decision:any={id:"d1",expectedEffect:{stage:"VIEW_TO_CONTACT"},confidence:.8,risk:"LOW",costKopecks:10000};

test("impression-to-view value includes view-to-contact as downstream conversion",()=>{
 const impressionDecision:any={...decision,id:"impression",expectedEffect:{stage:"IMPRESSION_TO_VIEW"}};
 const result=estimateEconomicPriority({
  decision:impressionDecision,
  funnel:{listingId:"l1",impressions:10000,views:1000,contacts:50,qualifiedLeads:25,viewings:10,reservations:5,deals:2},
  targetStageRate:.12,
  expectedRevenuePerDealKopecks:10_000_000,
 });
 assert.equal(result.evidenceComplete,true);
 // 200 incremental views × 5% view-to-contact × 50% × 40% × 50% × 40% = 0.4 deals.
 assert.ok(Math.abs((result.expectedIncrementalDeals??0)-0.4)<1e-12);
 assert.equal(result.expectedValueKopecks,4_000_000);
});

test("observed margin per deal is preferred over revenue when no explicit margin is configured",()=>{
 const result=estimateEconomicPriority({
  decision,
  funnel:{listingId:"l1",views:1000,contacts:50,qualifiedLeads:25,viewings:10,reservations:5,deals:2,marginKopecks:3_000_000,revenueKopecks:20_000_000},
  targetStageRate:.08,
  expectedRevenuePerDealKopecks:10_000_000,
 });
 assert.equal(result.evidenceComplete,true);
 // 30 incremental contacts × 50% × 40% × 50% × 40% = 1.2 deals × 1.5m margin.
 assert.ok(Math.abs((result.expectedIncrementalDeals??0)-1.2)<1e-12);
 assert.equal(result.expectedValueKopecks,1_800_000);
});

test("economic value uses downstream observed conversion",()=>{
 const result=estimateEconomicPriority({
  decision,
  funnel:{listingId:"l1",views:1000,contacts:50,qualifiedLeads:25,viewings:10,reservations:5,deals:2},
  targetStageRate:.08,
  expectedRevenuePerDealKopecks:10_000_000,
 });
 assert.equal(result.evidenceComplete,true);
 assert.ok((result.expectedIncrementalDeals??0)>0);
 assert.ok((result.expectedValueKopecks??0)>0);
});

test("missing downstream evidence does not invent value",()=>{
 const result=estimateEconomicPriority({
  decision,
  funnel:{listingId:"l1",views:1000,contacts:50},
  targetStageRate:.08,
  expectedRevenuePerDealKopecks:10_000_000,
 });
 assert.equal(result.evidenceComplete,false);
 assert.equal(result.expectedValueKopecks,undefined);
});

test("ranking favors evidenced higher economic value",()=>{
 const d2:any={...decision,id:"d2"};
 const ranked=rankDecisions([decision,d2],[
  {decisionId:"d1",expectedValueKopecks:100000,evidenceComplete:true,missing:[]},
  {decisionId:"d2",expectedValueKopecks:10000000,evidenceComplete:true,missing:[]},
 ]);
 assert.equal(ranked[0]?.decision.id,"d2");
});


test("invalid target rates and monetary evidence fail closed",()=>{
 for (const targetStageRate of [-0.1,1.1,Number.NaN]) {
  const result=estimateEconomicPriority({
   decision,
   funnel:{listingId:"l1",views:1000,contacts:50,qualifiedLeads:25,viewings:10,reservations:5,deals:2},
   targetStageRate,
   expectedRevenuePerDealKopecks:10_000_000,
  });
  assert.equal(result.evidenceComplete,false);
  assert.ok(result.missing.includes("targetStageRate"));
 }
 const fractionalRevenue=estimateEconomicPriority({
  decision,
  funnel:{listingId:"l1",views:1000,contacts:50,qualifiedLeads:25,viewings:10,reservations:5,deals:2},
  targetStageRate:.08,
  expectedRevenuePerDealKopecks:100.5,
 });
 assert.equal(fractionalRevenue.evidenceComplete,false);
 assert.ok(fractionalRevenue.missing.includes("expectedRevenuePerDealKopecks"));
});

test("impossible funnel counts cannot create artificial ROI",()=>{
 const result=estimateEconomicPriority({
  decision,
  funnel:{listingId:"l1",views:100,contacts:150,qualifiedLeads:25,viewings:10,reservations:5,deals:2},
  targetStageRate:.8,
  expectedRevenuePerDealKopecks:10_000_000,
 });
 assert.equal(result.evidenceComplete,false);
 assert.ok(result.missing.includes("stageNumerator"));
});

test("impossible downstream conversion fails closed",()=>{
 const result=estimateEconomicPriority({
  decision,
  funnel:{listingId:"l1",views:1000,contacts:50,qualifiedLeads:60,viewings:10,reservations:5,deals:2},
  targetStageRate:.08,
  expectedRevenuePerDealKopecks:10_000_000,
 });
 assert.equal(result.evidenceComplete,false);
 assert.ok(result.missing.includes("downstreamConversion"));
});


test("timestamped economic evidence older than policy window fails closed",()=>{
 const stale=estimateEconomicPriority({
  decision:{...decision,createdAt:"2026-10-30T00:00:00Z"},
  funnel:{listingId:"l1",views:1000,contacts:50,qualifiedLeads:25,viewings:10,reservations:5,deals:2},
  targetStageRate:.08,
  expectedRevenuePerDealKopecks:10_000_000,
  evidenceObservedAt:"2026-09-01T00:00:00Z",
  evaluatedAt:"2026-10-30T00:00:00Z",
 });
 assert.equal(stale.evidenceComplete,false);
 assert.ok(stale.missing.includes("freshEconomicEvidence"));

 const fresh=estimateEconomicPriority({
  decision:{...decision,createdAt:"2026-10-30T00:00:00Z"},
  funnel:{listingId:"l1",views:1000,contacts:50,qualifiedLeads:25,viewings:10,reservations:5,deals:2},
  targetStageRate:.08,
  expectedRevenuePerDealKopecks:10_000_000,
  evidenceObservedAt:"2026-10-20T00:00:00Z",
  evaluatedAt:"2026-10-30T00:00:00Z",
 });
 assert.equal(fresh.evidenceComplete,true);
});

test("future-dated economic evidence fails closed",()=>{
 const result=estimateEconomicPriority({
  decision:{...decision,createdAt:"2026-10-30T00:00:00Z"},
  funnel:{listingId:"l1",views:1000,contacts:50,qualifiedLeads:25,viewings:10,reservations:5,deals:2},
  targetStageRate:.08,
  expectedRevenuePerDealKopecks:10_000_000,
  evidenceObservedAt:"2026-11-01T00:00:00Z",
  evaluatedAt:"2026-10-30T00:00:00Z",
 });
 assert.equal(result.evidenceComplete,false);
 assert.ok(result.missing.includes("freshEconomicEvidence"));
});
