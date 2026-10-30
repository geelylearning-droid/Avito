import test from "node:test";
import assert from "node:assert/strict";
import { buildDailyPromotionPortfolio } from "../src/application/promotion/daily-promotion-portfolio.js";

const windows = [
  { id:"w1", listingId:"l1", source:"avito" as const, from:"2026-10-01T00:00:00Z", to:"2026-10-30T00:00:00Z", impressions:10000, views:1000, contacts:100, qualifiedLeads:50, spendKopecks:100000, capturedAt:"2026-10-30T00:00:00Z" },
  { id:"w2", listingId:"l2", source:"avito" as const, from:"2026-10-01T00:00:00Z", to:"2026-10-30T00:00:00Z", impressions:10000, views:1000, contacts:100, qualifiedLeads:50, spendKopecks:100000, capturedAt:"2026-10-30T00:00:00Z" },
  { id:"w3", listingId:"l2-crm", source:"crm" as const, from:"2026-10-01T00:00:00Z", to:"2026-10-30T00:00:00Z", deals:undefined, capturedAt:"2026-10-30T00:00:00Z" },
];

test("daily promotion portfolio fails closed when downstream economic evidence is missing", () => {
  const result = buildDailyPromotionPortfolio({
    windows,
    leads:[],
    listingIds:["l1"],
    policy:{incrementalSpendPerListingKopecks:10000,availableAdditionalBudgetKopecks:10000,minimumProtectedSpendKopecks:0},
    now:"2026-10-30T00:00:00Z",
  });
  assert.equal(result.allocation.allocatedAdditionalBudgetKopecks,0);
  assert.equal(result.allocation.ranked.length,0);
});

test("daily promotion portfolio can cut a loss-making listing without inventing deal value", () => {
  const lossWindows = [
    {
      id:"loss-avito", listingId:"loss", source:"avito" as const, from:"2026-10-01T00:00:00Z", to:"2026-10-30T00:00:00Z",
      impressions:10000, views:1000, contacts:100, spendKopecks:100000, capturedAt:"2026-10-30T00:00:00Z",
    },
    {
      id:"loss-crm", listingId:"loss", source:"crm" as const, from:"2026-10-01T00:00:00Z", to:"2026-10-30T00:00:00Z",
      marginKopecks:-20000, capturedAt:"2026-10-30T00:00:00Z",
    },
  ];
  const result = buildDailyPromotionPortfolio({
    windows:lossWindows,
    leads:[],
    listingIds:["loss"],
    policy:{incrementalSpendPerListingKopecks:10000,availableAdditionalBudgetKopecks:0,minimumProtectedSpendKopecks:10000},
    now:"2026-10-30T00:00:00Z",
  });
  assert.equal(result.cuts.length,1);
  assert.equal(result.cuts[0]?.reduceSpendKopecks,90000);
  assert.equal(result.plan?.maxCommitmentKopecks,0);
  assert.equal(result.plan?.preconditions.executionMustFailClosedUntilContractVerified,true);
});

test("daily promotion portfolio attaches an explicit pattern scope when provided", () => {
  const result = buildDailyPromotionPortfolio({
    windows:[{
      id:"scope", listingId:"scope", source:"avito" as const, from:"2026-10-01T00:00:00Z", to:"2026-10-30T00:00:00Z",
      impressions:10000, views:1000, contacts:100, spendKopecks:100000, capturedAt:"2026-10-30T00:00:00Z",
    }],
    leads:[],
    listingIds:["scope"],
    policy:{incrementalSpendPerListingKopecks:10000,availableAdditionalBudgetKopecks:10000,minimumProtectedSpendKopecks:0},
    patternKeyByListing:() => "PROPERTY_TYPE:APARTMENT",
    now:"2026-10-30T00:00:00Z",
  });
  assert.equal(result.allocation.ranked.length,0);
  assert.equal(result.funnels[0]?.listingId,"scope");
});
