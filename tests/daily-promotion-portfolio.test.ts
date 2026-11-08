import test from "node:test";
import assert from "node:assert/strict";
import { buildDailyPromotionPortfolio } from "../src/application/promotion/daily-promotion-portfolio.js";

const windows = [
  { id:"w1", listingId:"l1", source:"avito" as const, from:"2026-10-01T00:00:00Z", to:"2026-10-30T00:00:00Z", impressions:10000, views:1000, contacts:100, qualifiedLeads:50, spendKopecks:100000, capturedAt:"2026-10-30T00:00:00Z" },
  { id:"w2", listingId:"l2", source:"avito" as const, from:"2026-10-01T00:00:00Z", to:"2026-10-30T00:00:00Z", impressions:10000, views:1000, contacts:100, qualifiedLeads:50, spendKopecks:100000, capturedAt:"2026-10-30T00:00:00Z" },
];

const lossDoseCurve = {
  experimentId:"loss-dose",
  scopeKey:"loss-scope",
  status:"VALIDATED" as const,
  causalEligible:true,
  confidence:"HIGH" as const,
  validatedAt:"2026-10-01T00:00:00Z",
  staleAfter:"2027-02-01T00:00:00Z",
  segments:[{
    fromSpendKopecks:80000,toSpendKopecks:100000,incrementalSpendKopecks:20000,
    incrementalImpressions:200,impressionsPerRuble:1,impressionsLowerBound:1,
    incrementalMarginKopecks:-10000,incrementalMarginLowerBoundKopecks:-10000,incrementalMarginUpperBoundKopecks:-10000,marginPerRuble:-50,
  }],
  arms:{
    CONTROL:{listings:30,meanSpendKopecks:0,meanImpressions:0,meanMarginKopecks:0},
    LOW:{listings:30,meanSpendKopecks:40000,meanImpressions:400,meanMarginKopecks:20000},
    MEDIUM:{listings:30,meanSpendKopecks:70000,meanImpressions:700,meanMarginKopecks:35000},
    HIGH:{listings:30,meanSpendKopecks:100000,meanImpressions:1000,meanMarginKopecks:25000},
  },
  diminishingReturns:true,
  limitations:[],
};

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

test("daily promotion portfolio can cut a loss-making listing only after a mature lead-linked cohort", () => {
  const lossWindows = [
    {
      id:"loss-avito", listingId:"loss", source:"avito" as const, from:"2026-10-01T00:00:00Z", to:"2026-10-30T00:00:00Z",
      impressions:10000, views:1000, contacts:100, spendKopecks:100000, capturedAt:"2026-10-30T00:00:00Z",
    },
  ];
  const result = buildDailyPromotionPortfolio({
    windows:lossWindows,
    leads:[
      {id:"lead-loss",sourceRecordId:"crm-lead-loss",listingId:"loss",personKey:"person-loss",stage:"CONTACT",occurredAt:"2026-10-12T00:00:00Z",source:"crm"},
      {id:"deal-event-loss",listingId:"loss",personKey:"person-loss",stage:"DEAL",occurredAt:"2026-11-10T00:00:00Z",source:"crm"},
    ],
    dealFinancialOutcomes:[{id:"deal-loss",dealId:"deal-loss",listingId:"loss",personKey:"person-loss",leadSourceRecordId:"crm-lead-loss",marginKopecks:-20000,occurredAt:"2026-11-10T00:00:00Z",source:"crm",sourceRecordId:"crm-loss"}],
    crmFinancialsCompleteThrough:"2027-01-29T00:00:00Z",
    crmLeadsCompleteThrough:"2026-10-30T00:00:00Z",
    listingIds:["loss"],
    policy:{incrementalSpendPerListingKopecks:10000,availableAdditionalBudgetKopecks:0,minimumProtectedSpendKopecks:10000},
    causalDoseResponseCurves:[lossDoseCurve],
    patternKeyByListing:() => "loss-scope",
    now:"2027-01-30T00:00:00Z",
  });
  assert.equal(result.cuts.length,1);
  assert.equal(result.cuts[0]?.reduceSpendKopecks,20000);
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


test("unattributed deal margin cannot make a listing eligible for budget scaling", () => {
  const result = buildDailyPromotionPortfolio({
    windows:[{
      id:"u-avito", listingId:"u", source:"avito" as const, from:"2026-10-01T00:00:00Z", to:"2026-10-30T00:00:00Z",
      impressions:10000, views:1000, contacts:100, spendKopecks:100000, capturedAt:"2026-10-30T00:00:00Z",
    }],
    leads:[
      {id:"q",listingId:"u",personKey:"p",stage:"QUALIFIED",occurredAt:"2026-10-10T00:00:00Z",source:"crm"},
      {id:"v",listingId:"u",personKey:"p",stage:"VIEWING",occurredAt:"2026-10-11T00:00:00Z",source:"crm"},
      {id:"r",listingId:"u",personKey:"p",stage:"RESERVATION",occurredAt:"2026-10-12T00:00:00Z",source:"crm"},
      {id:"d",listingId:"u",personKey:"p",stage:"DEAL",occurredAt:"2026-10-13T00:00:00Z",source:"crm"},
    ],
    dealFinancialOutcomes:[{
      id:"finance-u",dealId:"deal-u",personKey:"p",marginKopecks:1_000_000,
      occurredAt:"2026-10-13T00:00:00Z",source:"crm",sourceRecordId:"crm-u",
    }],
    listingIds:["u"],
    policy:{incrementalSpendPerListingKopecks:10000,availableAdditionalBudgetKopecks:10000,minimumProtectedSpendKopecks:0},
    now:"2026-10-30T00:00:00Z",
  });
  assert.equal(result.allocation.allocatedAdditionalBudgetKopecks,0);
  assert.equal(result.allocation.ranked.length,0);
});


test("full ROMI alone cannot authorize additional spend without causal response evidence", () => {
  const result = buildDailyPromotionPortfolio({
    windows:[{id:"w",listingId:"romi",source:"avito",from:"2026-10-01T00:00:00Z",to:"2026-10-30T00:00:00Z",impressions:10000,views:1000,contacts:100,spendKopecks:100000,capturedAt:"2026-10-30T00:00:00Z"}],
    leads:[
      {id:"q",listingId:"romi",personKey:"p",stage:"QUALIFIED",occurredAt:"2026-10-10T00:00:00Z",source:"crm"},
      {id:"v",listingId:"romi",personKey:"p",stage:"VIEWING",occurredAt:"2026-10-11T00:00:00Z",source:"crm"},
      {id:"r",listingId:"romi",personKey:"p",stage:"RESERVATION",occurredAt:"2026-10-12T00:00:00Z",source:"crm"},
      {id:"d",listingId:"romi",personKey:"p",stage:"DEAL",occurredAt:"2026-10-13T00:00:00Z",source:"crm"},
    ],
    dealFinancialOutcomes:[{id:"f",dealId:"deal",listingId:"romi",personKey:"p",marginKopecks:1000000,occurredAt:"2026-10-13T00:00:00Z",source:"crm",sourceRecordId:"crm-deal"}],
    listingIds:["romi"],
    policy:{incrementalSpendPerListingKopecks:10000,availableAdditionalBudgetKopecks:10000,minimumProtectedSpendKopecks:0},
    now:"2026-10-30T00:00:00Z",
  });
  assert.equal(result.allocation.allocatedAdditionalBudgetKopecks,0);
  assert.equal(result.allocation.ranked.length,0);
});


test("daily portfolio cannot cut spend when financial outcome is not directly attributed", () => {
  const result=buildDailyPromotionPortfolio({
    windows:[{id:"cut-u",listingId:"cut-u",source:"avito",from:"2026-10-01T00:00:00Z",to:"2026-10-30T00:00:00Z",impressions:10000,views:1000,contacts:100,spendKopecks:100000,capturedAt:"2026-10-30T00:00:00Z"}],
    leads:[],
    dealFinancialOutcomes:[{id:"f-u",dealId:"d-u",personKey:"p",marginKopecks:-50000,occurredAt:"2026-10-20T00:00:00Z",source:"crm",sourceRecordId:"crm-u"}],
    listingIds:["cut-u"],policy:{incrementalSpendPerListingKopecks:10000,availableAdditionalBudgetKopecks:0,minimumProtectedSpendKopecks:10000},now:"2026-10-30T00:00:00Z",
  });
  assert.equal(result.cuts.length,0);
  assert.equal(result.releasedBudgetKopecks,0);
});


test("daily portfolio cannot cut spend when financial and CRM deal counts disagree", () => {
  const result=buildDailyPromotionPortfolio({
    windows:[{id:"cut-m",listingId:"cut-m",source:"avito",from:"2026-10-01T00:00:00Z",to:"2026-10-30T00:00:00Z",impressions:10000,views:1000,contacts:100,spendKopecks:100000,capturedAt:"2026-10-30T00:00:00Z"}],
    leads:[{id:"d1",listingId:"cut-m",personKey:"p1",stage:"DEAL",occurredAt:"2026-10-10T00:00:00Z",source:"crm"},{id:"d2",listingId:"cut-m",personKey:"p2",stage:"DEAL",occurredAt:"2026-10-11T00:00:00Z",source:"crm"}],
    dealFinancialOutcomes:[{id:"f-m",dealId:"d1",listingId:"cut-m",personKey:"p1",marginKopecks:-50000,occurredAt:"2026-10-10T00:00:00Z",source:"crm",sourceRecordId:"crm-m"}],
    listingIds:["cut-m"],policy:{incrementalSpendPerListingKopecks:10000,availableAdditionalBudgetKopecks:0,minimumProtectedSpendKopecks:10000},now:"2026-10-30T00:00:00Z",
  });
  assert.equal(result.cuts.length,0);
  assert.equal(result.releasedBudgetKopecks,0);
});


test("daily portfolio cannot cut when direct financial outcome is outside the Avito spend window", () => {
  const result=buildDailyPromotionPortfolio({
    windows:[{id:"cut-old",listingId:"cut-old",source:"avito",from:"2026-10-01T00:00:00Z",to:"2026-10-30T00:00:00Z",impressions:10000,views:1000,contacts:100,spendKopecks:100000,capturedAt:"2026-10-30T00:00:00Z"}],
    leads:[{id:"d-old",listingId:"cut-old",personKey:"p-old",stage:"DEAL",occurredAt:"2026-09-15T00:00:00Z",source:"crm"}],
    dealFinancialOutcomes:[{id:"f-old",dealId:"d-old",listingId:"cut-old",personKey:"p-old",marginKopecks:-50000,occurredAt:"2026-09-15T00:00:00Z",source:"crm",sourceRecordId:"crm-old"}],
    listingIds:["cut-old"],policy:{incrementalSpendPerListingKopecks:10000,availableAdditionalBudgetKopecks:0,minimumProtectedSpendKopecks:10000},now:"2026-10-30T00:00:00Z",
  });
  assert.equal(result.cuts.length,0);
  assert.equal(result.releasedBudgetKopecks,0);
});


test("daily portfolio cannot cut across a gap in Avito spend evidence", () => {
  const result=buildDailyPromotionPortfolio({
    windows:[
      {id:"gap-a",listingId:"gap",source:"avito",from:"2026-10-01T00:00:00Z",to:"2026-10-10T00:00:00Z",impressions:4000,views:400,contacts:40,spendKopecks:40000,capturedAt:"2026-10-30T00:00:00Z"},
      {id:"gap-b",listingId:"gap",source:"avito",from:"2026-10-20T00:00:00Z",to:"2026-10-30T00:00:00Z",impressions:6000,views:600,contacts:60,spendKopecks:60000,capturedAt:"2026-10-30T00:00:00Z"},
    ],
    leads:[{id:"gap-deal",listingId:"gap",personKey:"p-gap",stage:"DEAL",occurredAt:"2026-10-15T00:00:00Z",source:"crm"}],
    dealFinancialOutcomes:[{id:"gap-fin",dealId:"gap-deal",listingId:"gap",personKey:"p-gap",marginKopecks:-50000,occurredAt:"2026-10-15T00:00:00Z",source:"crm",sourceRecordId:"crm-gap"}],
    listingIds:["gap"],
    policy:{incrementalSpendPerListingKopecks:10000,availableAdditionalBudgetKopecks:0,minimumProtectedSpendKopecks:10000},
    now:"2026-10-30T00:00:00Z",
  });
  assert.equal(result.cuts.length,0);
  assert.equal(result.releasedBudgetKopecks,0);
});
