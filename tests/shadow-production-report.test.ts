import test from "node:test";
import assert from "node:assert/strict";
import { buildShadowProductionReport } from "../src/application/agent/shadow-production-report.js";

test("shadow report ranks paid listings with unknown or non-positive ROMI as money leaks",()=>{
 const listings=new Map<string,any>([
  ["good",{listingId:"good",unitEconomics:{status:"FULL_ROMI",spendKopecks:10000,marginKopecks:30000,romi:2,limitations:[]}}],
  ["bad",{listingId:"bad",unitEconomics:{status:"FULL_ROMI",spendKopecks:25000,marginKopecks:10000,romi:-0.6,limitations:[]}}],
  ["unknown",{listingId:"unknown",unitEconomics:{status:"PLATFORM_ONLY",spendKopecks:40000,limitations:["margin_unknown"]}}],
 ]);
 const report=buildShadowProductionReport({generatedAt:"2026-10-30T00:00:00Z",optimization:{analyzed:3,failed:0,failures:[],actionable:0,queue:[],observing:[]} as any,economicSnapshot:{listings,financialAttribution:{coverage:{total:2,attributed:2,direct:2,inferred:0,ambiguous:0,unattributed:0,attributedRate:1,directRate:1}}} as any});
 assert.deepEqual(report.moneyLeaks.map(x=>x.listingId),["unknown","bad"]);
 assert.equal(report.dataReadiness.score,80);
 assert.equal(report.dataReadiness.grade,"READY");
 assert.equal(report.economics.portfolioRomi,(40000-35000)/35000);
 assert.equal(report.economics.romiEligibleListings,2);
 assert.equal(report.economics.romiEligibleSpendKopecks,35000);
 assert.equal(report.managementSummary.moneyAtRiskKopecks,65000);
 assert.equal(report.managementSummary.provenLossKopecks,15000);
 assert.equal(report.managementSummary.unprovenSpendKopecks,40000);\n assert.equal(report.agencyEconomics.listingCount,3);\n assert.equal(report.agencyEconomics.spend.knownKopecks,75000);\n assert.equal(report.agencyEconomics.attributedContributionMargin.knownKopecks,40000);\n assert.equal(report.agencyEconomics.netAfterAvitoSpend.knownKopecks,-35000);\n assert.equal(report.agencyEconomics.netAfterAvitoSpend.comparableListings,2);\n assert.equal(report.agencyEconomics.romiEligible.listings,2);
});

test("shadow readiness stays poor when economics cannot be tied directly to listings",()=>{
 const listings=new Map<string,any>([["x",{listingId:"x",unitEconomics:{status:"PLATFORM_ONLY",spendKopecks:1000,limitations:["margin_unknown"]}}]]);
 const report=buildShadowProductionReport({generatedAt:"2026-10-30T00:00:00Z",optimization:{analyzed:1,failed:0,failures:[],actionable:0,queue:[],observing:[]} as any,economicSnapshot:{listings,financialAttribution:{coverage:{total:2,attributed:0,direct:0,inferred:0,ambiguous:1,unattributed:1,attributedRate:0,directRate:0}}} as any});
 assert.equal(report.dataReadiness.score,0);
 assert.equal(report.dataReadiness.grade,"POOR");
 assert.ok(report.blockers.includes("financial_attribution_not_fully_direct"));
});

test("spend without complete economics cannot dilute trusted portfolio ROMI",()=>{
 const listings=new Map<string,any>([
  ["trusted",{listingId:"trusted",unitEconomics:{status:"FULL_ROMI",spendKopecks:10000,marginKopecks:30000,romi:2,limitations:[]}}],
  ["unknown",{listingId:"unknown",unitEconomics:{status:"PLATFORM_ONLY",spendKopecks:90000,limitations:["margin_unknown"]}}],
 ]);
 const report=buildShadowProductionReport({generatedAt:"2026-10-30T00:00:00Z",optimization:{analyzed:2,failed:0,failures:[],actionable:0,queue:[],observing:[]} as any,economicSnapshot:{listings,financialAttribution:{coverage:{total:1,attributed:1,direct:1,inferred:0,ambiguous:0,unattributed:0,attributedRate:1,directRate:1}}} as any});
 assert.equal(report.economics.portfolioRomi,2);
 assert.equal(report.economics.knownSpendKopecks,100000);
 assert.equal(report.economics.romiEligibleSpendKopecks,10000);\n assert.equal(report.agencyEconomics.spend.knownKopecks,100000);\n assert.equal(report.agencyEconomics.attributedContributionMargin.knownKopecks,30000);\n assert.equal(report.agencyEconomics.netAfterAvitoSpend.knownKopecks,20000);\n assert.equal(report.agencyEconomics.netAfterAvitoSpend.comparableListings,1);
});
test("absence of financial outcomes is distinct from bad attribution",()=>{
 const listings=new Map<string,any>();
 const report=buildShadowProductionReport({generatedAt:"2026-10-30T00:00:00Z",optimization:{analyzed:0,failed:0,failures:[],actionable:0,queue:[],observing:[]} as any,economicSnapshot:{listings,financialAttribution:{coverage:{total:0,attributed:0,direct:0,inferred:0,ambiguous:0,unattributed:0,attributedRate:0,directRate:0}}} as any});
 assert.ok(report.blockers.includes("no_financial_outcomes"));
 assert.ok(!report.blockers.includes("financial_attribution_not_fully_direct"));
});
