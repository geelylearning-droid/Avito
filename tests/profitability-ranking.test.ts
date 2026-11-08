import test from "node:test";
import assert from "node:assert/strict";
import { buildProfitabilityRanking } from "../src/application/analytics/profitability-ranking.js";

test("ranking orders fully attributed realized ROMI and excludes incomplete or zero-spend rows",()=>{
 const report=buildProfitabilityRanking([
  {listingId:"high",status:"FULL_ROMI",spendKopecks:10000,marginKopecks:40000,romi:3,qualifiedLeads:8,costPerQualifiedLeadKopecks:1250,deals:2,costPerDealKopecks:5000},
  {listingId:"profit",status:"FULL_ROMI",spendKopecks:100000,marginKopecks:250000,romi:1.5},
  {listingId:"loss",status:"FULL_ROMI",spendKopecks:20000,marginKopecks:10000,romi:-.5},
  {listingId:"unknown",status:"PLATFORM_ONLY",spendKopecks:90000,marginKopecks:null,romi:null},
  {listingId:"zero",status:"FULL_ROMI",spendKopecks:0,marginKopecks:10000,romi:null},
 ]);
 assert.equal(report.basis,"OBSERVED_FULL_ROMI_COHORTS_NOT_MARGINAL_CAUSAL");
 assert.deepEqual(report.rows.map(row=>row.listingId),["high","profit","loss"]);
 assert.deepEqual(report.rows.map(row=>row.rank),[1,2,3]);
 assert.equal(report.rows[0]?.netContributionAfterAvitoSpendKopecks,30000);
 assert.equal(report.rows[0]?.costPerQualifiedLeadKopecks,1250);
 assert.equal(report.eligibleListings,3);
 assert.equal(report.excludedListings,2);
});
