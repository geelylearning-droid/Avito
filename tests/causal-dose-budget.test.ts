import test from "node:test";
import assert from "node:assert/strict";
import { buildPromotionBudgetActionPlan, rankBudgetOpportunities } from "../src/application/promotion/budget-optimizer.js";

const curve=(scopeKey:string)=>({
  experimentId:"00000000-0000-4000-8000-000000000001",
  scopeKey,
  status:"VALIDATED" as const,
  confidence:"HIGH" as const,
  causalEligible:true,
  validatedAt:"2026-10-01T00:00:00Z",
  staleAfter:"2026-11-30T00:00:00Z",
  segments:[
    {fromSpendKopecks:0,toSpendKopecks:10000,incrementalSpendKopecks:10000,incrementalImpressions:1000,impressionsPerRuble:10,impressionsLowerBound:1,incrementalMarginKopecks:100000,incrementalMarginLowerBoundKopecks:100000,incrementalMarginUpperBoundKopecks:100000,marginPerRuble:1000},
    {fromSpendKopecks:10000,toSpendKopecks:20000,incrementalSpendKopecks:10000,incrementalImpressions:500,impressionsPerRuble:5,impressionsLowerBound:1,incrementalMarginKopecks:50000,incrementalMarginLowerBoundKopecks:50000,incrementalMarginUpperBoundKopecks:50000,marginPerRuble:500},
    {fromSpendKopecks:20000,toSpendKopecks:30000,incrementalSpendKopecks:10000,incrementalImpressions:250,impressionsPerRuble:2.5,impressionsLowerBound:1,incrementalMarginKopecks:25000,incrementalMarginLowerBoundKopecks:25000,incrementalMarginUpperBoundKopecks:25000,marginPerRuble:250},
  ],
  arms:{CONTROL:{listings:10,meanSpendKopecks:0,meanImpressions:0,meanMarginKopecks:0},LOW:{listings:10,meanSpendKopecks:10000,meanImpressions:1000,meanMarginKopecks:100000},MEDIUM:{listings:10,meanSpendKopecks:20000,meanImpressions:1500,meanMarginKopecks:150000},HIGH:{listings:10,meanSpendKopecks:30000,meanImpressions:1750,meanMarginKopecks:175000}},
  diminishingReturns:true,
  limitations:[],
});

const base={
  listingId:"00000000-0000-4000-8000-000000000010",
  currentSpendKopecks:0,
  proposedAdditionalSpendKopecks:10000,
  expectedAdditionalImpressions:500,
  expectedViewRate:1,
  expectedContactRate:1,
  expectedQualifiedRate:1,
  expectedViewingRate:1,
  expectedReservationRate:1,
  expectedDealRate:1,
  economicValuePerDealKopecks:20000,
  confidence:"HIGH" as const,
  status:"ELIGIBLE" as const,
};

test("uses an exact-scope validated causal dose curve for budget ranking",()=>{
  const ranked=rankBudgetOpportunities({
    availableAdditionalBudgetKopecks:10000,
    opportunities:[{...base,patternKey:"PROPERTY_TYPE:APARTMENT",causalDoseResponseCurve:curve("PROPERTY_TYPE:APARTMENT")}],
    decisionId:"00000000-0000-4000-8000-000000000020",
    createdAt:"2026-10-30T00:00:00Z",
    expiresAt:"2026-10-31T00:00:00Z",
  });
  assert.equal(ranked.length,1);
  assert.equal(ranked[0]!.expectedAdditionalImpressions,1000);
});

test("does not transfer a validated dose curve across scopes",()=>{
  const ranked=rankBudgetOpportunities({
    availableAdditionalBudgetKopecks:10000,
    opportunities:[{...base,patternKey:"PROPERTY_TYPE:STUDIO",causalDoseResponseCurve:curve("PROPERTY_TYPE:APARTMENT")}],
    decisionId:"00000000-0000-4000-8000-000000000021",
    createdAt:"2026-10-30T00:00:00Z",
    expiresAt:"2026-10-31T00:00:00Z",
  });
  assert.equal(ranked.length,0);
});


test("allocates diminishing causal tranches before a weaker alternative",()=>{
  const a={...base,listingId:"00000000-0000-4000-8000-000000000030",patternKey:"PROPERTY_TYPE:APARTMENT",causalDoseResponseCurve:curve("PROPERTY_TYPE:APARTMENT")};
  const b={...base,listingId:"00000000-0000-4000-8000-000000000031",expectedAdditionalImpressions:10,economicValuePerDealKopecks:2000,patternKey:"PROPERTY_TYPE:STUDIO",causalDoseResponseCurve:curve("PROPERTY_TYPE:STUDIO")};
  const result=buildPromotionBudgetActionPlan({
    availableAdditionalBudgetKopecks:15000,
    opportunities:[a,b],
    decisionId:"00000000-0000-4000-8000-000000000032",
    createdAt:"2026-10-30T00:00:00Z",
    expiresAt:"2026-10-31T00:00:00Z",
  });
  const allocations=result.plan?.payload.allocations as Array<{listingId:string;additionalSpendKopecks:number}>|undefined;
  assert.deepEqual(allocations?.map((x)=>[x.listingId,x.additionalSpendKopecks]),[
    ["00000000-0000-4000-8000-000000000030",10000],
    ["00000000-0000-4000-8000-000000000031",5000],
  ]);
});


test("confidence can outweigh a higher raw marginal ROMI",()=>{
  const highRaw={...base,listingId:"00000000-0000-4000-8000-000000000040",confidence:"MEDIUM" as const,expectedAdditionalImpressions:1200,economicValuePerDealKopecks:20,patternKey:"HIGH_RAW",causalDoseResponseCurve:{...curve("HIGH_RAW"),segments:[{...curve("HIGH_RAW").segments[0]!,incrementalImpressions:1200,impressionsPerRuble:12,impressionsLowerBound:1,incrementalMarginKopecks:150000,incrementalMarginLowerBoundKopecks:150000,incrementalMarginUpperBoundKopecks:150000,marginPerRuble:1500}]}};
  const reliable={...base,listingId:"00000000-0000-4000-8000-000000000041",confidence:"HIGH" as const,expectedAdditionalImpressions:1000,economicValuePerDealKopecks:20,patternKey:"RELIABLE",causalDoseResponseCurve:curve("RELIABLE")};
  const ranked=rankBudgetOpportunities({
    availableAdditionalBudgetKopecks:10000,
    opportunities:[highRaw,reliable],
    decisionId:"00000000-0000-4000-8000-000000000042",
    createdAt:"2026-10-30T00:00:00Z",
    expiresAt:"2026-10-31T00:00:00Z",
  });
  assert.equal(ranked[0]?.listingId,reliable.listingId);
  assert.ok((ranked[1]?.marginalRomI ?? 0)>(ranked[0]?.marginalRomI ?? 0));
  assert.ok((ranked[0]?.confidenceAdjustedMarginalRomI ?? 0)>(ranked[1]?.confidenceAdjustedMarginalRomI ?? 0));
});


test("allocation interleaves listings when later causal tranche saturates",()=>{
  const a={...base,listingId:"00000000-0000-4000-8000-000000000050",proposedAdditionalSpendKopecks:30000,patternKey:"PROPERTY_TYPE:APARTMENT",causalDoseResponseCurve:curve("PROPERTY_TYPE:APARTMENT")};
  const weakerCurve={...curve("PROPERTY_TYPE:STUDIO"),segments:[{...curve("PROPERTY_TYPE:STUDIO").segments[0]!,incrementalMarginKopecks:80000,incrementalMarginLowerBoundKopecks:80000,incrementalMarginUpperBoundKopecks:80000,marginPerRuble:800}]};
  const b={...base,listingId:"00000000-0000-4000-8000-000000000051",proposedAdditionalSpendKopecks:10000,expectedAdditionalImpressions:300,economicValuePerDealKopecks:200,patternKey:"PROPERTY_TYPE:STUDIO",causalDoseResponseCurve:weakerCurve};
  const result=buildPromotionBudgetActionPlan({
    availableAdditionalBudgetKopecks:30000,
    opportunities:[a,b],
    decisionId:"00000000-0000-4000-8000-000000000052",
    createdAt:"2026-10-30T00:00:00Z",
    expiresAt:"2026-10-31T00:00:00Z",
  });
  const allocations=result.plan?.payload.allocations as Array<{listingId:string;additionalSpendKopecks:number}>|undefined;
  assert.deepEqual(allocations?.map((x)=>x.listingId),[
    a.listingId,
    b.listingId,
    a.listingId,
  ]);
});


test("allocator derives causal tranche economics from spend and incremental margin, not redundant marginPerRuble",()=>{
  const malformed=curve("PROPERTY_TYPE:APARTMENT");
  malformed.segments[0]!.marginPerRuble=1;
  const opportunity={...base,patternKey:"PROPERTY_TYPE:APARTMENT",causalDoseResponseCurve:malformed};
  const result=buildPromotionBudgetActionPlan({
    availableAdditionalBudgetKopecks:10000,
    opportunities:[opportunity],
    decisionId:"00000000-0000-4000-8000-000000000060",
    createdAt:"2026-10-30T00:00:00Z",
    expiresAt:"2026-10-31T00:00:00Z",
  });
  const allocations=result.plan?.payload.allocations as Array<{expectedAdditionalMarginKopecks:number;marginalRomI:number}>|undefined;
  assert.equal(allocations?.[0]?.expectedAdditionalMarginKopecks,100000);
  assert.equal(allocations?.[0]?.marginalRomI,9);
});


test("stale causal curve cannot allocate advertising budget",()=>{
  const stale={...curve("PROPERTY_TYPE:APARTMENT"),staleAfter:"2026-10-29T23:59:59Z"};
  const result=buildPromotionBudgetActionPlan({
    availableAdditionalBudgetKopecks:10000,
    opportunities:[{...base,patternKey:"PROPERTY_TYPE:APARTMENT",causalDoseResponseCurve:stale}],
    decisionId:"00000000-0000-4000-8000-000000000070",
    createdAt:"2026-10-30T00:00:00Z",
    expiresAt:"2026-10-31T00:00:00Z",
  });
  assert.equal(result.allocatedAdditionalBudgetKopecks,0);
  assert.equal(result.ranked.length,0);
  assert.equal(result.plan,undefined);
});


test("does not fall back to aggregate margin when causal curve covers only part of requested spend",()=>{
  const opportunity={
    ...base,
    currentSpendKopecks:25000,
    proposedAdditionalSpendKopecks:10000,
    patternKey:"PARTIAL_SCOPE",
    causalDoseResponseCurve:curve("PARTIAL_SCOPE"),
  };
  const result=buildPromotionBudgetActionPlan({
    availableAdditionalBudgetKopecks:10000,
    opportunities:[opportunity],
    decisionId:"00000000-0000-4000-8000-000000000080",
    createdAt:"2026-10-30T00:00:00Z",
    expiresAt:"2026-10-31T00:00:00Z",
  });
  assert.equal(result.allocatedAdditionalBudgetKopecks,0);
  assert.equal(result.unallocatedBudgetKopecks,10000);
  assert.equal(result.plan,undefined);
});


test("budget optimizer stops at first tranche not proven profitable by its conservative margin bound",()=>{
  const c=curve("PROPERTY_TYPE:APARTMENT");
  c.segments[1]!.incrementalMarginLowerBoundKopecks=5000;
  c.segments[1]!.incrementalMarginUpperBoundKopecks=15000;
  c.segments[2]!.incrementalMarginLowerBoundKopecks=50000;
  c.segments[2]!.incrementalMarginUpperBoundKopecks=70000;
  const opportunity={...base,proposedAdditionalSpendKopecks:30000,patternKey:"PROPERTY_TYPE:APARTMENT",causalDoseResponseCurve:c};
  const result=buildPromotionBudgetActionPlan({
    availableAdditionalBudgetKopecks:30000,opportunities:[opportunity],
    decisionId:"00000000-0000-4000-8000-000000000090",
    createdAt:"2026-10-30T00:00:00Z",expiresAt:"2026-10-31T00:00:00Z",
  });
  const allocations=result.plan?.payload.allocations as Array<{additionalSpendKopecks:number;expectedAdditionalMarginKopecks:number}>|undefined;
  assert.deepEqual(allocations?.map(x=>[x.additionalSpendKopecks,x.expectedAdditionalMarginKopecks]),[[10000,100000]]);
});
