import assert from "node:assert/strict";
import test from "node:test";
import { buildListingUnitEconomics } from "../src/application/analytics/unit-economics.js";

test("unit economics joins platform spend to CRM outcomes and margin",()=>{
 const x=buildListingUnitEconomics({listingId:"l1",views:1000,contacts:100,qualifiedLeads:40,viewings:20,reservations:10,deals:5,spendKopecks:100000,marginKopecks:500000});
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
 const x=buildListingUnitEconomics({listingId:"l1",contacts:10,deals:1,spendKopecks:0,marginKopecks:100000});
 assert.equal(x.romi,undefined);
 assert.equal(x.costPerContactKopecks,0);
 assert.equal(x.status,"DOWNSTREAM_PROXY");
});


test("marginal ROMI measures the next budget increment rather than historical average",async()=>{
 const {estimateMarginalRomi}=await import("../src/application/analytics/unit-economics.js");
 const economics=buildListingUnitEconomics({listingId:"l1",contacts:100,qualifiedLeads:40,deals:5,spendKopecks:100000,marginKopecks:500000});
 const x=estimateMarginalRomi({economics,additionalSpendKopecks:50000,expectedIncrementalDeals:1,marginPerIncrementalDealKopecks:120000,confidence:0.8});
 assert.equal(x.expectedIncrementalMarginKopecks,120000);
 assert.equal(x.marginalRomi,1.4);
 assert.equal(x.eligible,true);
});

test("marginal ROMI refuses scaling when only platform proxy evidence exists",async()=>{
 const {estimateMarginalRomi}=await import("../src/application/analytics/unit-economics.js");
 const economics=buildListingUnitEconomics({listingId:"l1",contacts:100,spendKopecks:100000});
 const x=estimateMarginalRomi({economics,additionalSpendKopecks:50000,expectedIncrementalDeals:1,marginPerIncrementalDealKopecks:120000,confidence:0.8});
 assert.equal(x.eligible,false);
 assert.equal(x.reason,"full_romi_history_required");
});
