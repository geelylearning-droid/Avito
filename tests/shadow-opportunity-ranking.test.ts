import test from "node:test";
import assert from "node:assert/strict";
import { buildShadowOpportunityRanking } from "../src/application/promotion/shadow-opportunity-ranking.js";

const base=(id:string)=>({listingId:id,currentSpendKopecks:10000,proposedAdditionalSpendKopecks:10000,expectedAdditionalImpressions:1000,expectedViewRate:1,expectedContactRate:1,expectedQualifiedRate:1,expectedViewingRate:1,expectedReservationRate:1,expectedDealRate:0.1,economicValuePerDealKopecks:100000,confidence:"HIGH" as const,status:"ELIGIBLE" as const,patternKey:"scope"});

test("shadow ranking labels observational opportunity but never makes it executable",()=>{
 const [row]=buildShadowOpportunityRanking({opportunities:[base("x")],createdAt:"2026-10-30T00:00:00Z"});
 assert.equal(row?.evidence,"OBSERVATIONAL_HYPOTHESIS");
 assert.equal(row?.executable,false);
 assert.equal(row?.marginalRomI,undefined);
});

test("shadow ranking exposes marginal economics only from fresh causal dose evidence",()=>{
 const opportunity={...base("x"),causalDoseResponseCurve:{experimentId:"e",scopeKey:"scope",validatedAt:"2026-10-29T00:00:00Z",staleAfter:"2026-11-29T00:00:00Z",status:"VALIDATED" as const,confidence:"HIGH" as const,segments:[{fromSpendKopecks:10000,toSpendKopecks:20000,incrementalSpendKopecks:10000,incrementalImpressions:1000,impressionsPerRuble:10,impressionsLowerBound:5,incrementalMarginKopecks:20000,incrementalMarginLowerBoundKopecks:15000,incrementalMarginUpperBoundKopecks:25000,marginPerRuble:2}],arms:{} as any,diminishingReturns:false,causalEligible:true,limitations:[]}};
 const [row]=buildShadowOpportunityRanking({opportunities:[opportunity],createdAt:"2026-10-30T00:00:00Z"});
 assert.equal(row?.evidence,"CAUSAL_VALIDATED");
 assert.equal(row?.executable,false);
 assert.ok((row?.expectedAdditionalMarginKopecks??0)>0);
 assert.ok((row?.marginalRomI??0)>0);
});

test("stale causal curve falls back to observational hypothesis",()=>{
 const opportunity={...base("x"),causalDoseResponseCurve:{experimentId:"e",scopeKey:"scope",validatedAt:"2026-09-01T00:00:00Z",staleAfter:"2026-10-01T00:00:00Z",status:"VALIDATED" as const,confidence:"HIGH" as const,segments:[],arms:{} as any,diminishingReturns:false,causalEligible:true,limitations:[]}};
 const [row]=buildShadowOpportunityRanking({opportunities:[opportunity],createdAt:"2026-10-30T00:00:00Z"});
 assert.equal(row?.evidence,"OBSERVATIONAL_HYPOTHESIS");
 assert.equal(row?.executable,false);
});
