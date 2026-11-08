import assert from "node:assert/strict";
import test from "node:test";
import { buildDataReconciliationReport } from "../src/application/analytics/data-reconciliation.js";

const listingId = "listing-1";
const from = "2026-10-01T00:00:00.000Z";
const to = "2026-10-30T00:00:00.000Z";

test("reconciliation report exposes missing lead IDs, orphan financial links and independent watermarks", () => {
  const report = buildDataReconciliationReport({
    generatedAt: "2026-11-01T00:00:00.000Z",
    dataset: {
      items: [{ listing: { id: listingId } } as never],
      properties: [],
      windows: [{
        id: "w", listingId, source: "avito", from, to,
        spendKopecks: 1000, capturedAt: to,
      }],
      leads: [
        { id: "l1", listingId, personKey: "p1", stage: "CONTACT", source: "crm", sourceRecordId: "lead-1", occurredAt: "2026-10-10T00:00:00.000Z" },
        { id: "l2", listingId, personKey: "p2", stage: "CONTACT", source: "crm", occurredAt: "2026-10-11T00:00:00.000Z" },
      ],
      dealFinancialOutcomes: [
        { id: "f1", dealId: "d1", listingId, personKey: "p1", leadSourceRecordId: "missing-lead", marginKopecks: 5000, occurredAt: "2026-10-20T00:00:00.000Z", source: "crm", sourceRecordId: "deal-1" },
        { id: "f2", dealId: "d2", listingId, personKey: "p2", marginKopecks: 2000, occurredAt: "2026-10-21T00:00:00.000Z", source: "crm", sourceRecordId: "deal-2" },
      ],
      crmLeadsCompleteThrough: to,
    },
  });

  assert.equal(report.portfolio.listings, 1);
  assert.equal(report.portfolio.listingsWithAvitoEvidence, 1);
  assert.equal(report.portfolio.listingsWithSpendEvidence, 1);
  assert.equal(report.portfolio.crmContactEvents, 2);
  assert.equal(report.portfolio.contactsMissingSourceId, 1);
  assert.equal(report.portfolio.financialOutcomesMissingLeadLink, 1);
  assert.equal(report.portfolio.financialOutcomesWithUnknownLead, 1);
  assert.equal(report.completeness.leadsWatermarkPresent, true);
  assert.equal(report.completeness.financialsWatermarkPresent, false);
  assert.equal(report.listings[0]?.contactsMissingSourceId, 1);
  assert.equal(report.listings[0]?.financialOutcomesWithUnknownLead, 1);
  assert.equal(report.listings[0]?.unitEconomicsStatus === "FULL_ROMI", false);
  assert.equal(report.listings[0]?.readiness, "OBSERVATION_ONLY");
  assert.ok(report.listings[0]?.blockers.some((blocker) => blocker.code === "CONTACT_ID_MISSING"));
  assert.ok(report.listings[0]?.blockers.some((blocker) => blocker.code === "FINANCIAL_LINK_UNKNOWN"));
  assert.ok(report.listings[0]?.blockers.some((blocker) => blocker.code === "FINANCIAL_WATERMARK_MISSING"));
});


test("reconciliation reports duplicate source IDs and exact cohort watermark maturity gates", () => {
  const report = buildDataReconciliationReport({
    generatedAt: "2026-11-01T00:00:00.000Z",
    dataset: {
      items: [{ listing: { id: listingId } } as never],
      properties: [],
      windows: [{ id: "w", listingId, source: "avito", from, to, spendKopecks: 1000, capturedAt: to }],
      leads: [
        { id: "l1", listingId, personKey: "p1", stage: "CONTACT", source: "crm", sourceRecordId: "duplicate-lead", occurredAt: "2026-10-10T00:00:00.000Z" },
        { id: "l2", listingId, personKey: "p2", stage: "CONTACT", source: "crm", sourceRecordId: "duplicate-lead", occurredAt: "2026-10-11T00:00:00.000Z" },
      ],
      dealFinancialOutcomes: [
        { id: "f1", dealId: "d1", listingId, personKey: "p1", marginKopecks: 5000, occurredAt: "2026-10-20T00:00:00.000Z", source: "crm", sourceRecordId: "duplicate-finance" },
        { id: "f2", dealId: "d2", listingId, personKey: "p2", marginKopecks: 2000, occurredAt: "2026-10-21T00:00:00.000Z", source: "crm", sourceRecordId: "duplicate-finance" },
      ],
      crmLeadsCompleteThrough: to,
      crmFinancialsCompleteThrough: to,
    },
  });

  const listing = report.listings[0]!;
  assert.equal(report.portfolio.duplicateLeadSourceIdGroups, 1);
  assert.equal(report.portfolio.duplicateFinancialSourceIdGroups, 1);
  assert.equal(listing.duplicateLeadSourceIdGroups, 1);
  assert.equal(listing.duplicateFinancialSourceIdGroups, 1);
  assert.equal(listing.financialEvidence, "INCOMPLETE_COHORT");
  assert.notEqual(listing.unitEconomicsStatus, "FULL_ROMI");
  assert.equal(listing.leadWatermarkThroughExposure, true);
  assert.equal(listing.financialWatermarkThroughMaturity, false);
  assert.equal(listing.cohortMatured, false);
  assert.equal(listing.cohortMaturesAt, "2027-01-28T00:00:00.000Z");
  assert.ok(listing.blockers.some((blocker) => blocker.code === "DUPLICATE_LEAD_SOURCE_ID"));
  assert.ok(listing.blockers.some((blocker) => blocker.code === "DUPLICATE_FINANCIAL_SOURCE_ID"));
  assert.ok(listing.blockers.some((blocker) => blocker.code === "FINANCIAL_WATERMARK_BEHIND"));
  assert.ok(listing.blockers.some((blocker) => blocker.code === "COHORT_NOT_MATURED"));
});

test("empty portfolio produces a valid empty reconciliation report", () => {
  const report = buildDataReconciliationReport({
    generatedAt: "2026-11-01T00:00:00.000Z",
    dataset: { items: [], properties: [], windows: [], leads: [] },
  });
  assert.equal(report.portfolio.listings, 0);
  assert.deepEqual(report.listings, []);
  assert.equal(report.portfolio.listingsBlocked, 0);
  assert.equal(report.portfolio.listingsObservationOnly, 0);
});


test("reconciliation counts duplicate deal IDs separately from duplicate source IDs", () => {
  const report = buildDataReconciliationReport({
    generatedAt: "2026-11-01T00:00:00.000Z",
    dataset: {
      items: [{ listing: { id: listingId } } as never],
      properties: [],
      windows: [{ id: "w", listingId, source: "avito", from, to, spendKopecks: 1000, capturedAt: to }],
      leads: [],
      dealFinancialOutcomes: [
        { id: "f1", dealId: "same-deal", listingId, personKey: "p1", marginKopecks: 5000, occurredAt: "2026-10-20T00:00:00.000Z", source: "crm", sourceRecordId: "finance-1" },
        { id: "f2", dealId: "same-deal", listingId, personKey: "p2", marginKopecks: 2000, occurredAt: "2026-10-21T00:00:00.000Z", source: "crm", sourceRecordId: "finance-2" },
      ],
    },
  });
  assert.equal(report.portfolio.duplicateFinancialSourceIdGroups, 0);
  assert.equal(report.portfolio.duplicateFinancialDealIdGroups, 1);
  assert.equal(report.listings[0]?.duplicateFinancialDealIdGroups, 1);
  assert.ok(report.listings[0]?.blockers.some((blocker) => blocker.code === "DUPLICATE_FINANCIAL_DEAL_ID"));
});


test("reconciliation exposes Avito observation freshness without inventing a stale threshold", () => {
  const report = buildDataReconciliationReport({
    generatedAt: "2026-11-01T00:00:00.000Z",
    dataset: {
      items: [{ listing: { id: listingId } } as never],
      properties: [],
      windows: [{ id: "w", listingId, source: "avito", from, to, spendKopecks: 1000, capturedAt: "2026-10-31T23:00:00.000Z" }],
      leads: [],
    },
  });
  assert.equal(report.portfolio.latestAvitoCapturedAt, "2026-10-31T23:00:00.000Z");
  assert.equal(report.portfolio.avitoDataAgeSeconds, 3600);
  assert.equal(report.listings[0]?.latestAvitoCapturedAt, "2026-10-31T23:00:00.000Z");
  assert.equal(report.listings[0]?.avitoDataAgeSeconds, 3600);
});


test("reconciliation assigns cross-listing duplicate CRM IDs to affected listings", () => {
  const report = buildDataReconciliationReport({
    generatedAt: "2026-11-01T00:00:00.000Z",
    dataset: {
      items: [{ listing: { id: "listing-1" } }, { listing: { id: "listing-2" } }] as never,
      properties: [],
      windows: [
        { id: "w1", listingId: "listing-1", source: "avito", from, to, spendKopecks: 1000, capturedAt: to },
        { id: "w2", listingId: "listing-2", source: "avito", from, to, spendKopecks: 1000, capturedAt: to },
      ],
      leads: [
        { id: "l1", listingId: "listing-1", personKey: "p1", stage: "CONTACT", source: "crm", sourceRecordId: "same-source-id", occurredAt: "2026-10-10T00:00:00.000Z" },
        { id: "l2", listingId: "listing-2", personKey: "p2", stage: "CONTACT", source: "crm", sourceRecordId: "same-source-id", occurredAt: "2026-10-11T00:00:00.000Z" },
      ],
    },
  });
  assert.equal(report.portfolio.duplicateLeadSourceIdGroups, 1);
  assert.equal(report.listings[0]?.duplicateLeadSourceIdGroups, 1);
  assert.equal(report.listings[1]?.duplicateLeadSourceIdGroups, 1);
  assert.ok(report.listings[0]?.blockers.some((blocker) => blocker.code === "DUPLICATE_LEAD_SOURCE_ID"));
  assert.ok(report.listings[1]?.blockers.some((blocker) => blocker.code === "DUPLICATE_LEAD_SOURCE_ID"));
});


test("overlapping Avito windows are reported and block economic readiness without crashing", () => {
  const report = buildDataReconciliationReport({
    generatedAt: "2026-11-01T00:00:00.000Z",
    dataset: {
      items: [{ listing: { id: listingId } } as never],
      properties: [],
      windows: [
        { id: "w1", listingId, source: "avito", from, to: "2026-10-20T00:00:00.000Z", spendKopecks: 1000, capturedAt: to },
        { id: "w2", listingId, source: "avito", from: "2026-10-15T00:00:00.000Z", to, spendKopecks: 2000, capturedAt: to },
      ],
      leads: [],
    },
  });
  assert.equal(report.portfolio.listingsWithOverlappingAvitoWindows, 1);
  assert.equal(report.listings[0]?.overlappingAvitoWindowPairs, 1);
  assert.equal(report.listings[0]?.readiness, "BLOCKED");
  assert.ok(report.listings[0]?.blockers.some((blocker) => blocker.code === "AVITO_WINDOW_OVERLAP"));
});

test("invalid Avito window boundaries are reported as blockers", () => {
  const report = buildDataReconciliationReport({
    generatedAt: "2026-11-01T00:00:00.000Z",
    dataset: {
      items: [{ listing: { id: listingId } } as never],
      properties: [],
      windows: [{ id: "bad", listingId, source: "avito", from: to, to: from, spendKopecks: 1000, capturedAt: to }],
      leads: [],
    },
  });
  assert.equal(report.portfolio.listingsWithInvalidAvitoWindows, 1);
  assert.equal(report.listings[0]?.invalidAvitoWindows, 1);
  assert.equal(report.listings[0]?.readiness, "BLOCKED");
  assert.ok(report.listings[0]?.blockers.some((blocker) => blocker.code === "AVITO_WINDOW_INVALID"));
});


test("reconciliation reports active inventory content coverage including listings filtered from analysis", () => {
  const dataset = {
    items: [{ listing: { id: listingId } } as never],
    properties: [],
    windows: [],
    leads: [],
    inventory: {
      activeListingIds: [listingId, "listing-no-content"],
      experimentListingIds: ["historical-experiment"],
      activeListingsMissingContentIds: ["listing-no-content"],
      experimentListingsMissingContentIds: ["historical-experiment"],
    },
  };
  const report = buildDataReconciliationReport({dataset,generatedAt:"2026-11-01T00:00:00.000Z"});
  assert.equal(report.portfolio.inventorySourceAvailable,true);
  assert.equal(report.portfolio.activeInventoryListings,2);
  assert.equal(report.portfolio.activeListingsWithContent,1);
  assert.equal(report.portfolio.activeListingsMissingContent,1);
  assert.equal(report.portfolio.activeContentCoveragePercent,50);
  assert.deepEqual(report.portfolio.activeListingsMissingContentIds,["listing-no-content"]);
  assert.equal(report.portfolio.experimentListings,1);
  assert.equal(report.portfolio.experimentListingsMissingContent,1);
});

test("reconciliation marks inventory coverage unknown when provider has no inventory source snapshot", () => {
  const report = buildDataReconciliationReport({
    dataset: {items:[],properties:[],windows:[],leads:[]},
    generatedAt:"2026-11-01T00:00:00.000Z",
  });
  assert.equal(report.portfolio.inventorySourceAvailable,false);
  assert.equal(report.portfolio.activeInventoryListings,undefined);
  assert.equal(report.portfolio.activeContentCoveragePercent,undefined);
});


test("reconciliation exposes platform-active listings attached to unavailable properties",()=>{
 const report=buildDataReconciliationReport({generatedAt:"2026-11-01T00:00:00.000Z",dataset:{
  items:[],properties:[],windows:[],leads:[],inventory:{activeListingIds:["sold-listing"],experimentListingIds:[],activeListingsMissingContentIds:[],experimentListingsMissingContentIds:[],activeListingsWithNonAvailablePropertyIds:["sold-listing"],activeListingsWithMissingPropertyIds:[]}
 }});
 assert.equal(report.portfolio.activeInventoryListings,1);
 assert.deepEqual(report.portfolio.activeListingsWithNonAvailablePropertyIds,["sold-listing"]);
});


test("reconciliation flags multiple active publications for review without treating them as duplicates automatically",()=>{
 const report=buildDataReconciliationReport({generatedAt:"2026-11-01T00:00:00.000Z",dataset:{items:[],properties:[],windows:[],leads:[],inventory:{
  activeListingIds:["l1","l2"],experimentListingIds:[],activeListingsMissingContentIds:[],experimentListingsMissingContentIds:[],
  propertiesWithMultipleActiveListings:[{propertyId:"p1",listingIds:["l1","l2"]}],listingStateCounts:{ACTIVE:2,ARCHIVED:1,UNKNOWN_STATE:1},orphanContentVersionCount:3,agencyOwnershipVerification:"NOT_CONFIGURED"
 }}});
 assert.equal(report.portfolio.propertiesWithMultipleActiveListingsCount,1);
 assert.deepEqual(report.portfolio.unknownListingStates,["UNKNOWN_STATE"]);
 assert.equal(report.portfolio.orphanContentVersionCount,3);
 assert.equal(report.portfolio.agencyOwnershipVerification,"NOT_CONFIGURED");
});


test("portfolio reconciliation exposes property-only contacts and deals ambiguous across active listings", () => {
  const propertyId="property-shared";
  const first="listing-shared-1";
  const second="listing-shared-2";
  const report=buildDataReconciliationReport({
    generatedAt:"2026-11-01T00:00:00.000Z",
    dataset:{
      items:[{listing:{id:first}},{listing:{id:second}}] as never,
      properties:[],
      windows:[
        {id:"w1",listingId:first,source:"avito",from,to,spendKopecks:1000,capturedAt:to},
        {id:"w2",listingId:second,source:"avito",from,to,spendKopecks:1000,capturedAt:to},
      ],
      leads:[
        {id:"amb-contact",propertyId,personKey:"person-1",stage:"CONTACT",source:"crm",sourceRecordId:"amb-lead",occurredAt:"2026-10-10T00:00:00.000Z"},
      ],
      dealFinancialOutcomes:[
        {id:"amb-finance",dealId:"deal-amb",propertyId,personKey:"person-1",leadSourceRecordId:"amb-lead",marginKopecks:5000,occurredAt:"2026-10-20T00:00:00.000Z",source:"crm",sourceRecordId:"finance-amb"},
      ],
      activeListingIdsByProperty:new Map([[propertyId,[first,second]]]),
    } as never,
  });
  assert.equal(report.portfolio.ambiguousPropertyOnlyContacts,1);
  assert.equal(report.portfolio.ambiguousPropertyOnlyFinancialOutcomes,1);
  assert.deepEqual(report.portfolio.ambiguousPropertyAttribution,[
    {propertyId,listingIds:[first,second],contactEvents:1,financialOutcomes:1},
  ]);
  assert.equal(report.listings[0]?.crmContacts,0);
  assert.equal(report.listings[1]?.crmContacts,0);
});


test("reconciliation identifies financial links that point to a non-CONTACT CRM stage", () => {
 const report = buildDataReconciliationReport({
  generatedAt: "2027-01-30T00:00:00.000Z",
  dataset: {
   items: [{ listing: { id: listingId } } as never],
   properties: [],
   windows: [{ id: "w", listingId, source: "avito", from, to, spendKopecks: 1000, capturedAt: to }],
   leads: [
    { id: "qualified", listingId, personKey: "person-1", stage: "QUALIFIED", source: "crm", sourceRecordId: "qualified-id", occurredAt: "2026-10-10T00:00:00.000Z" },
   ],
   dealFinancialOutcomes: [
    { id: "finance", dealId: "deal-1", listingId, personKey: "person-1", leadSourceRecordId: "qualified-id", marginKopecks: 5000, occurredAt: "2026-10-20T00:00:00.000Z", source: "crm", sourceRecordId: "finance-id" },
   ],
   crmLeadsCompleteThrough: to,
   crmFinancialsCompleteThrough: "2027-01-29T00:00:00.000Z",
  },
 });
 assert.equal(report.portfolio.financialOutcomesWithInvalidLead, 1);
 assert.equal(report.listings[0]?.financialOutcomesWithInvalidLead, 1);
 assert.ok(report.listings[0]?.blockers.some((blocker) => blocker.code === "FINANCIAL_LINK_INVALID"));
 assert.notEqual(report.listings[0]?.unitEconomicsStatus, "FULL_ROMI");
});


test("Avito freshness chooses the latest capture by timestamp instant across timezone offsets", () => {
 const first = "listing-1";
 const second = "listing-2";
 const report = buildDataReconciliationReport({
  generatedAt: "2026-11-01T01:00:00.000Z",
  dataset: {
   items: [{ listing: { id: first } }, { listing: { id: second } }] as never,
   properties: [],
   windows: [
    { id: "w1", listingId: first, source: "avito", from, to, spendKopecks: 1000, capturedAt: "2026-10-31T23:00:00.000Z" },
    { id: "w2", listingId: second, source: "avito", from, to, spendKopecks: 1000, capturedAt: "2026-11-01T00:00:00.000+02:00" },
   ],
   leads: [],
  },
 });
 assert.equal(report.portfolio.latestAvitoCapturedAt, "2026-10-31T23:00:00.000Z");
 assert.equal(report.portfolio.avitoDataAgeSeconds, 7200);
 assert.equal(report.listings[1]?.latestAvitoCapturedAt, "2026-11-01T00:00:00.000+02:00");
 assert.equal(report.listings[1]?.avitoDataAgeSeconds, 10800);
});
