import test from "node:test";
import assert from "node:assert/strict";
import { buildDailyListingTrend } from "../src/application/analytics/daily-listing-trend.js";
import type { DealFinancialOutcome, LeadEvent, PlatformMetricWindow } from "../src/domain/model.js";

const DAY = 86_400_000;
const generatedAt = "2026-11-09T06:00:00.000Z";
const listingId = "11111111-1111-4111-8111-111111111111";
const propertyId = "22222222-2222-4222-8222-222222222222";

function fixture() {
  const now = Date.parse(generatedAt);
  const today = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  const first = today - 120 * DAY;
  const windows: PlatformMetricWindow[] = [];
  const leads: LeadEvent[] = [];
  const outcomes: DealFinancialOutcome[] = [];
  for (let day = 0; day < 120; day += 1) {
    const from = first + day * DAY;
    const to = from + DAY;
    windows.push({
      id: "metric-" + day, listingId, from: new Date(from).toISOString(), to: new Date(to).toISOString(),
      views: 200, contacts: 10, spendKopecks: 10_000, source: "avito", capturedAt: generatedAt,
    });
    const qualifiedCount = day >= 23 && day < 30 ? 3 : day >= 16 && day < 23 ? 5 : 4;
    for (let index = 0; index < qualifiedCount; index += 1) {
      leads.push({
        id: "contact-" + day + "-" + index, listingId, propertyId,
        personKey: "contact-person-" + day + "-" + index,
        stage: "CONTACT", occurredAt: new Date(from + 1000 + index).toISOString(), source: "crm",
        sourceRecordId: "crm-contact-" + day + "-" + index,
      });
      leads.push({
        id: "qualified-" + day + "-" + index, listingId, propertyId,
        personKey: "contact-person-" + day + "-" + index, stage: "QUALIFIED",
        occurredAt: new Date(from + 2000 + index).toISOString(), source: "crm",
        sourceRecordId: "crm-qualified-" + day + "-" + index,
        originatingContactSourceRecordId: "crm-contact-" + day + "-" + index,
      });
      if (index === 0) {
        for (const [stage, offset] of [["VIEWING", 3000], ["RESERVATION", 4000], ["DEAL", 5000], ["LOST", 6000]] as const) {
          leads.push({
            id: stage.toLowerCase() + "-" + day, listingId, propertyId,
            personKey: "contact-person-" + day + "-0", stage,
            occurredAt: new Date(from + offset).toISOString(), source: "crm",
            sourceRecordId: "crm-" + stage.toLowerCase() + "-" + day,
            originatingContactSourceRecordId: "crm-contact-" + day + "-0",
          });
        }
      }
    }
    const margin = day >= 22 && day < 29 ? 15_000 : day >= 15 && day < 22 ? 30_000 : 20_000;
    outcomes.push({
      id: "outcome-" + day, dealId: "deal-" + day, listingId, propertyId,
      personKey: "contact-person-" + day + "-0", leadSourceRecordId: "crm-contact-" + day + "-0",
      marginKopecks: margin, occurredAt: new Date(to + 30 * DAY).toISOString(),
      source: "crm", sourceRecordId: "finance-deal-" + day,
    });
  }
  return { windows, leads, outcomes, dealFinancialOutcomes: outcomes };
}

test("builds separate non-overlapping listing-day signals for CPQL and matured net contribution", () => {
  const data = fixture();
  const result = buildDailyListingTrend({
    generatedAt,
    listingIds: [listingId],
    ...data,
    crmLeadsCompleteThrough: generatedAt,
    crmFinancialsCompleteThrough: generatedAt,
    activeListingIdsByProperty: new Map([[propertyId, [listingId]]]),
  });
  assert.equal(result.observationUnit, "LISTING_UTC_DAY");
  assert.equal(result.cohortMaturationDays, 90);
  assert.equal(result.coverage.exactDailyWindows, 105);
  const latestCohort = result.observations.find((row) => row.day === new Date(Date.UTC(2026, 7, 10)).toISOString());
  assert.equal(latestCohort?.crmContacts, 3);
  assert.equal(latestCohort?.qualifiedLeads, 3);
  assert.equal(latestCohort?.viewings, 1);
  assert.equal(latestCohort?.reservations, 1);
  assert.equal(latestCohort?.deals, 1);
  assert.equal(latestCohort?.lost, 1);
  const immatureRecentCohort = result.observations.find((row) => row.day === "2026-11-08T00:00:00.000Z");
  assert.equal(immatureRecentCohort?.qualifiedLeadCoverage, "INCOMPLETE");
  assert.equal(immatureRecentCohort?.qualifiedLeads, undefined);
  const cpql = result.signals.find((signal) => signal.metric === "CPQL");
  assert.ok(cpql);
  assert.equal(cpql.direction, "WORSENING");
  assert.equal(cpql.previousPeriod.qualifiedLeads, 35);
  assert.equal(cpql.recentPeriod.qualifiedLeads, 21);
  assert.equal(cpql.recentPeriod.to, "2026-08-11T00:00:00.000Z");
  const contactToViewing = result.signals.find((signal) => signal.metric === "CONTACT_TO_VIEWING_RATE");
  assert.ok(contactToViewing);
  assert.equal(contactToViewing.previousValue, 0.2);
  assert.ok(Math.abs(contactToViewing.recentValue - 1 / 3) < 1e-9);
  assert.equal(contactToViewing.direction, "IMPROVING");
  const contactToLost = result.signals.find((signal) => signal.metric === "CONTACT_TO_LOST_EVENT_RATE");
  assert.ok(contactToLost);
  assert.equal(contactToLost.direction, "WORSENING");
  const margin = result.signals.find((signal) => signal.metric === "NET_CONTRIBUTION_PER_SPEND");
  assert.ok(margin);
  assert.equal(margin.evidence, "MATURED_FINANCIAL_COHORT");
  assert.equal(margin.direction, "WORSENING");
  assert.ok(result.limitations.includes("portfolio_trends_withheld_without_historical_inventory_snapshots"));
});

test("does not manufacture CPQL when CRM lead watermark is incomplete", () => {
  const data = fixture();
  const result = buildDailyListingTrend({
    generatedAt, listingIds: [listingId], ...data,
    crmLeadsCompleteThrough: "2026-10-01T00:00:00.000Z",
    crmFinancialsCompleteThrough: generatedAt,
  });
  assert.equal(result.signals.some((signal) => signal.metric === "CPQL"), false);
  assert.ok(result.observations.every((row) => row.qualifiedLeads === undefined || row.qualifiedLeadCoverage === "COMPLETE"));
});

test("requires exact single UTC-day Avito windows and refuses duplicate daily rows", () => {
  const data = fixture();
  const duplicate = { ...data.windows[25]!, id: "duplicate-window" };
  data.windows.push(duplicate);
  const result = buildDailyListingTrend({
    generatedAt, listingIds: [listingId], ...data,
    crmLeadsCompleteThrough: generatedAt, crmFinancialsCompleteThrough: generatedAt,
  });
  assert.equal(result.coverage.exactDailyWindows, 104);
  assert.equal(result.signals.some((signal) => signal.metric === "CPQL"), false);
});

test("does not claim a matured financial result when the 90-day finance watermark is missing", () => {
  const data = fixture();
  const result = buildDailyListingTrend({
    generatedAt, listingIds: [listingId], ...data,
    crmLeadsCompleteThrough: generatedAt,
  });
  assert.equal(result.coverage.maturedFinancialDays, 0);
  assert.equal(result.signals.some((signal) => signal.metric === "NET_CONTRIBUTION_PER_SPEND"), false);
});

test("rejects invalid thresholds, lookback and metric values", () => {
  const data = fixture();
  assert.throws(() => buildDailyListingTrend({
    generatedAt, listingIds: [listingId], ...data, relativeChangeThreshold: 1,
  }), /threshold/);
  assert.throws(() => buildDailyListingTrend({
    generatedAt, listingIds: [listingId], ...data, lookbackDays: 13,
  }), /lookback/);
  data.windows[0]!.spendKopecks = -1;
  assert.throws(() => buildDailyListingTrend({
    generatedAt, listingIds: [listingId], ...data,
  }), /spend/);
});

test("does not infer historical listing attribution from current property-only records", () => {
  const data = fixture();
  const propertyOnly = { ...data.outcomes[17]!, id: "property-only-finance", dealId: "property-only-deal",
    listingId: undefined, propertyId, sourceRecordId: "property-only-source",
    occurredAt: new Date(Date.parse(data.windows[17]!.from) + 12 * 60 * 60 * 1000).toISOString() };
  data.outcomes.push(propertyOnly);
  const result = buildDailyListingTrend({
    generatedAt, listingIds: [listingId], ...data,
    crmLeadsCompleteThrough: generatedAt, crmFinancialsCompleteThrough: generatedAt,
    propertyIdByListing: new Map([[listingId, propertyId]]),
  });
  assert.equal(result.coverage.maturedFinancialDays, 12);
  assert.equal(result.signals.some((signal) => signal.metric === "NET_CONTRIBUTION_PER_SPEND"), false);
});

test("does not use property-only qualified leads in historical listing CPQL", () => {
  const data = fixture();
  data.leads.push({
    id: "ambiguous-qualified", propertyId, personKey: "ambiguous-person", stage: "QUALIFIED",
    occurredAt: "2026-08-09T12:00:00.000Z", source: "crm", sourceRecordId: "ambiguous-qualified-source",
  });
  const result = buildDailyListingTrend({
    generatedAt, listingIds: [listingId], ...data,
    crmLeadsCompleteThrough: generatedAt, crmFinancialsCompleteThrough: generatedAt,
    propertyIdByListing: new Map([[listingId, propertyId]]),
  });
  assert.equal(result.signals.some((signal) => signal.metric === "CPQL"), false);
});

test("flags a complete seven-day collapse in Avito view-to-contact conversion", () => {
  const data = fixture();
  const now = Date.parse(generatedAt);
  const today = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  for (const row of data.windows) {
    if (Date.parse(row.from) >= today - 7 * DAY) row.contacts = 0;
  }
  const result = buildDailyListingTrend({
    generatedAt, listingIds: [listingId], ...data,
    crmLeadsCompleteThrough: generatedAt, crmFinancialsCompleteThrough: generatedAt,
  });
  const conversion = result.signals.find((signal) => signal.metric === "VIEW_TO_CONTACT_RATE");
  assert.ok(conversion);
  assert.equal(conversion.direction, "WORSENING");
  assert.equal(conversion.recentValue, 0);
});

test("flags a complete seven-day collapse in qualified leads even when CPQL is undefined", () => {
  const data = fixture();
  const now = Date.parse(generatedAt);
  const today = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  const matureRecentStart = today - 97 * DAY;
  const matureRecentEnd = today - 90 * DAY;
  const filtered = data.leads.filter((lead) =>
    !(lead.stage === "QUALIFIED" && Date.parse(lead.occurredAt) >= matureRecentStart
      && Date.parse(lead.occurredAt) < matureRecentEnd));
  const result = buildDailyListingTrend({
    generatedAt, listingIds: [listingId], windows: data.windows, leads: filtered,
    dealFinancialOutcomes: data.dealFinancialOutcomes,
    crmLeadsCompleteThrough: generatedAt, crmFinancialsCompleteThrough: generatedAt,
  });
  const volume = result.signals.find((signal) => signal.metric === "QUALIFIED_LEAD_COUNT");
  assert.ok(volume);
  assert.equal(volume.direction, "WORSENING");
  assert.equal(volume.recentValue, 0);
  assert.equal(result.signals.some((signal) => signal.metric === "CPQL"), false);
});


test("withholds cohort qualification when a linked CRM stage has a mismatched person identity", () => {
  const data = fixture();
  const event = data.leads.find((lead) => lead.stage === "QUALIFIED" && lead.occurredAt.startsWith("2026-08-10"))!;
  event.personKey = "different-person";
  const result = buildDailyListingTrend({
    generatedAt, listingIds: [listingId], ...data,
    crmLeadsCompleteThrough: generatedAt, crmFinancialsCompleteThrough: generatedAt,
  });
  const affectedDay = result.observations.find((row) => row.day === "2026-08-10T00:00:00.000Z");
  assert.equal(affectedDay?.qualifiedLeadCoverage, "INCOMPLETE");
  assert.equal(affectedDay?.qualifiedLeads, undefined);
});


test("does not extend a mature 90-day CRM cohort with later stage events", () => {
  const data = fixture();
  const lateContact = data.leads.find((lead) =>
    lead.stage === "CONTACT" && lead.occurredAt.startsWith("2026-08-10") && lead.personKey.endsWith("-1"))!;
  data.leads.push({
    id: "late-viewing-after-maturity", listingId, propertyId, personKey: lateContact.personKey,
    stage: "VIEWING", occurredAt: "2026-11-10T12:00:00.000Z", source: "crm",
    sourceRecordId: "crm-late-viewing-after-maturity",
    originatingContactSourceRecordId: lateContact.sourceRecordId,
  });
  const result = buildDailyListingTrend({
    generatedAt, listingIds: [listingId], ...data,
    crmLeadsCompleteThrough: generatedAt, crmFinancialsCompleteThrough: generatedAt,
  });
  const cohort = result.observations.find((row) => row.day === "2026-08-10T00:00:00.000Z");
  assert.equal(cohort?.qualifiedLeadCoverage, "COMPLETE");
  assert.equal(cohort?.viewings, 1);
});


test("withholds a cohort when a linked stage event predates its originating CONTACT", () => {
  const data = fixture();
  const contact = data.leads.find((lead) =>
    lead.stage === "CONTACT" && lead.occurredAt.startsWith("2026-08-10"))!;
  data.leads.push({
    id: "viewing-before-contact", listingId, propertyId, personKey: contact.personKey,
    stage: "VIEWING", occurredAt: "2026-08-10T00:00:00.000Z", source: "crm",
    sourceRecordId: "crm-viewing-before-contact",
    originatingContactSourceRecordId: contact.sourceRecordId,
  });
  const result = buildDailyListingTrend({
    generatedAt, listingIds: [listingId], ...data,
    crmLeadsCompleteThrough: generatedAt, crmFinancialsCompleteThrough: generatedAt,
  });
  const cohort = result.observations.find((row) => row.day === "2026-08-10T00:00:00.000Z");
  assert.equal(cohort?.qualifiedLeadCoverage, "INCOMPLETE");
});


test("accepts a stage event without listing/property when its exact CONTACT link is valid", () => {
  const data = fixture();
  const contact = data.leads.find((lead) =>
    lead.stage === "CONTACT" && lead.occurredAt.startsWith("2026-08-10") && lead.personKey.endsWith("-1"))!;
  data.leads.push({
    id: "unscoped-linked-viewing", personKey: contact.personKey, stage: "VIEWING",
    occurredAt: "2026-08-10T01:00:00.000Z", source: "crm",
    sourceRecordId: "crm-unscoped-linked-viewing",
    originatingContactSourceRecordId: contact.sourceRecordId,
  });
  const result = buildDailyListingTrend({
    generatedAt, listingIds: [listingId], ...data,
    crmLeadsCompleteThrough: generatedAt, crmFinancialsCompleteThrough: generatedAt,
  });
  const cohort = result.observations.find((row) => row.day === "2026-08-10T00:00:00.000Z");
  assert.equal(cohort?.qualifiedLeadCoverage, "COMPLETE");
  assert.equal(cohort?.viewings, 2);
});

test("blocks CRM cohort completeness when an unscoped stage event has no CONTACT link", () => {
  const data = fixture();
  data.leads.push({
    id: "unscoped-unlinked-stage", personKey: "unknown-person", stage: "QUALIFIED",
    occurredAt: "2026-08-10T01:00:00.000Z", source: "crm",
    sourceRecordId: "crm-unscoped-unlinked-stage",
  });
  const result = buildDailyListingTrend({
    generatedAt, listingIds: [listingId], ...data,
    crmLeadsCompleteThrough: generatedAt, crmFinancialsCompleteThrough: generatedAt,
  });
  const cohort = result.observations.find((row) => row.day === "2026-08-10T00:00:00.000Z");
  assert.equal(cohort?.qualifiedLeadCoverage, "INCOMPLETE");
});


test("blocks CRM cohort completeness when a CONTACT event has no listing or property identity", () => {
  const data = fixture();
  data.leads.push({
    id: "unscoped-contact", personKey: "unscoped-person", stage: "CONTACT",
    occurredAt: "2026-08-10T00:30:00.000Z", source: "crm",
    sourceRecordId: "crm-unscoped-contact",
  });
  const result = buildDailyListingTrend({
    generatedAt, listingIds: [listingId], ...data,
    crmLeadsCompleteThrough: generatedAt, crmFinancialsCompleteThrough: generatedAt,
  });
  const cohort = result.observations.find((row) => row.day === "2026-08-10T00:00:00.000Z");
  assert.equal(cohort?.qualifiedLeadCoverage, "INCOMPLETE");
  assert.equal(cohort?.crmContacts, undefined);
  assert.notEqual(cohort?.financialEvidence, "MATURED");
});


test("withholds a cohort when the CONTACT property identity conflicts with its listing", () => {
  const data = fixture();
  const contact = data.leads.find((lead) =>
    lead.stage === "CONTACT" && lead.occurredAt.startsWith("2026-08-10"))!;
  contact.propertyId = "33333333-3333-4333-8333-333333333333";
  const result = buildDailyListingTrend({
    generatedAt, listingIds: [listingId], ...data,
    crmLeadsCompleteThrough: generatedAt, crmFinancialsCompleteThrough: generatedAt,
    propertyIdByListing: new Map([[listingId, propertyId]]),
  });
  const cohort = result.observations.find((row) => row.day === "2026-08-10T00:00:00.000Z");
  assert.equal(cohort?.qualifiedLeadCoverage, "INCOMPLETE");
});
