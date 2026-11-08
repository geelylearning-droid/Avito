import assert from "node:assert/strict";
import test from "node:test";
import { buildListingUnitEconomics } from "../src/application/analytics/unit-economics.js";

test("unit economics joins platform spend to CRM outcomes and margin",()=>{
 const x=buildListingUnitEconomics({listingId:"l1",views:1000,contacts:100,qualifiedLeads:40,viewings:20,reservations:10,deals:5,spendKopecks:100000},{total:5,attributed:5,direct:5,inferred:0,ambiguous:0,unattributed:0,attributedRate:1,directRate:1},500000);
 assert.equal(x.costPerContactKopecks,1000);
 assert.equal(x.costPerQualifiedLeadKopecks,2500);
 assert.equal(x.costPerDealKopecks,20000);
 assert.equal(x.contactToQualifiedRate,0.4);
 assert.equal(x.romi,4);
 assert.equal(x.status,"FULL_ROMI");
 assert.deepEqual(x.limitations,[]);
});

test("unit economics explicitly degrades to platform-only when CRM outcomes are absent",()=>{
 const x=buildListingUnitEconomics({listingId:"l1",views:1000,contacts:100,spendKopecks:100000});
 assert.equal(x.status,"PLATFORM_ONLY");
 assert.equal(x.romi,undefined);
 assert.ok(x.limitations.includes("qualified_leads_unknown"));
 assert.ok(x.limitations.includes("deals_unknown"));
 assert.ok(x.limitations.includes("margin_unknown"));
});

test("zero spend does not fabricate ROMI or cost metrics",()=>{
 const x=buildListingUnitEconomics({listingId:"l1",contacts:10,deals:1,spendKopecks:0},undefined,100000);
 assert.equal(x.romi,undefined);
 assert.equal(x.costPerContactKopecks,0);
 assert.equal(x.status,"DOWNSTREAM_PROXY");
});


test("full ROMI is blocked when CRM outcome attribution is incomplete",()=>{
 const coverage={total:5,attributed:4,direct:4,inferred:0,ambiguous:1,unattributed:0,attributedRate:0.8,directRate:0.8};
 const x=buildListingUnitEconomics({listingId:"l1",contacts:20,qualifiedLeads:10,deals:2,spendKopecks:100000},coverage,300000);
 assert.equal(x.romi,2);
 assert.equal(x.status,"DOWNSTREAM_PROXY");
 assert.ok(x.limitations.includes("outcome_attribution_incomplete"));
});

test("full ROMI requires direct attribution, not inferred property attribution",()=>{
 const coverage={total:5,attributed:5,direct:4,inferred:1,ambiguous:0,unattributed:0,attributedRate:1,directRate:0.8};
 const x=buildListingUnitEconomics({listingId:"l1",contacts:20,qualifiedLeads:10,deals:2,spendKopecks:100000},coverage);
 assert.equal(x.status,"DOWNSTREAM_PROXY");
 assert.ok(x.limitations.includes("outcome_attribution_not_fully_direct"));
});

test("fully direct CRM attribution permits full ROMI",()=>{
 const coverage={total:2,attributed:2,direct:2,inferred:0,ambiguous:0,unattributed:0,attributedRate:1,directRate:1};
 const x=buildListingUnitEconomics({listingId:"l1",deals:2,spendKopecks:100000},coverage,300000);
 assert.equal(x.status,"FULL_ROMI");
});

test("deal economics without attribution evidence cannot claim full ROMI",()=>{
 const x=buildListingUnitEconomics({listingId:"l1",deals:1,spendKopecks:100000},undefined,300000);
 assert.equal(x.romi,2);
 assert.equal(x.status,"DOWNSTREAM_PROXY");
 assert.ok(x.limitations.includes("outcome_attribution_unknown"));
});


test("financial deal count mismatch cannot produce FULL_ROMI", () => {
  const e = buildListingUnitEconomics(
    {listingId:"l", spendKopecks:100000, contacts:10, qualifiedLeads:2, viewings:1, reservations:1, deals:2},
    {total:1,attributed:1,direct:1,inferred:0,ambiguous:0,unattributed:0,attributedRate:1,directRate:1},
    1000000,
    1,
  );
  assert.notEqual(e.status,"FULL_ROMI");
  assert.ok(e.limitations.includes("financial_deal_count_mismatch"));
  assert.equal(e.romi,undefined);
});

test("global incomplete attribution blocks FULL_ROMI even when listing-local coverage is direct",()=>{
 const coverage={total:1,attributed:1,direct:1,inferred:0,ambiguous:0,unattributed:0,attributedRate:1,directRate:1,globalCoverageComplete:false};
 const x=buildListingUnitEconomics({listingId:"l1",deals:1,spendKopecks:100000},coverage,300000);
 assert.equal(x.status,"DOWNSTREAM_PROXY");
 assert.ok(x.limitations.includes("global_financial_attribution_incomplete"));
});


test("CRM deal-stage count exceeding financial deals prevents full ROMI",()=>{
 const result=buildListingUnitEconomics(
  {listingId:"l",contacts:10,qualifiedLeads:2,viewings:1,reservations:1,deals:1,crmDealStageCount:2,spendKopecks:10000},
  {total:1,attributed:1,direct:1,inferred:0,ambiguous:0,unattributed:0,attributedRate:1,directRate:1,globalCoverageComplete:true},
  50000,1
 );
 assert.equal(result.romi,undefined);
 assert.ok(result.limitations.includes("crm_deal_stage_exceeds_financial_records"));
});
