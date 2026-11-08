import assert from "node:assert/strict";
import test from "node:test";
import { buildEconomicSnapshot } from "../src/application/analytics/economic-snapshot.js";

const listingId="00000000-0000-4000-8000-000000000010";
const from="2026-10-01T00:00:00.000Z";
const to="2026-10-30T00:00:00.000Z";
const maturity="2027-01-28T00:00:00.000Z";
const now="2027-01-30T00:00:00.000Z";
const watermark="2027-01-29T00:00:00.000Z";
const window={id:"w",listingId,source:"avito" as const,from,to,contacts:10,spendKopecks:100000,capturedAt:to};
const contact={id:"lead-row",listingId,personKey:"p",stage:"CONTACT" as const,occurredAt:"2026-10-20T00:00:00.000Z",source:"crm" as const,sourceRecordId:"crm-lead-1"};
const dealStage={id:"deal-stage",listingId,personKey:"p",stage:"DEAL" as const,occurredAt:"2026-10-25T00:00:00.000Z",source:"crm" as const};
const finance={id:"f",dealId:"deal",listingId,personKey:"p",leadSourceRecordId:"crm-lead-1",marginKopecks:300000,occurredAt:"2026-11-15T00:00:00.000Z",source:"crm" as const,sourceRecordId:"crm-deal"};

function build(overrides:Partial<Parameters<typeof buildEconomicSnapshot>[0]>={}) {
 return buildEconomicSnapshot({
  listingIds:[listingId],windows:[window],leads:[contact,dealStage],dealFinancialOutcomes:[finance],
  crmFinancialsCompleteThrough:watermark,crmLeadsCompleteThrough:to,now,...overrides,
 });
}

test("FULL_ROMI uses only financial deals linked to leads acquired in the Avito exposure cohort",()=>{
 const item=build().listings.get(listingId)!;
 assert.equal(item.unitEconomics.status,"FULL_ROMI");
 assert.equal(item.unitEconomics.romi,2);
 assert.equal(item.financialDealCount,1);
 assert.equal(item.dealEconomics?.marginKopecks,300000);
 assert.equal(item.financialEvidence,"DIRECT_ONLY");
});

test("a deal closed in the maturation period is attributed to its exposure-period lead",()=>{
 const item=build().listings.get(listingId)!;
 assert.equal(item.financialDealCount,1);
 assert.equal(item.dealEconomics?.marginKopecks,300000);
});

test("a deal linked to a pre-window lead is excluded from the mature empty exposure cohort",()=>{
 const oldLead={...contact,occurredAt:"2026-09-15T00:00:00.000Z",sourceRecordId:"old-lead"};
 const oldFinance={...finance,leadSourceRecordId:"old-lead"};
 const item=build({leads:[oldLead],dealFinancialOutcomes:[oldFinance]}).listings.get(listingId)!;
 assert.equal(item.financialDealCount,0);
 assert.equal(item.dealEconomics,undefined);
 assert.equal(item.unitEconomics.marginKopecks,0);
 assert.equal(item.unitEconomics.romi,-1);
 assert.equal(item.unitEconomics.status,"FULL_ROMI");
 assert.equal(item.financialEvidence,"MATURED_ZERO_DEALS");
});

test("an immature cohort cannot infer zero margin from missing financial outcomes",()=>{
 const item=build({dealFinancialOutcomes:[],now:"2026-11-08T00:00:00.000Z",crmFinancialsCompleteThrough:"2026-11-08T00:00:00.000Z"}).listings.get(listingId)!;
 assert.equal(item.financialDealCount,undefined);
 assert.equal(item.unitEconomics.marginKopecks,undefined);
 assert.notEqual(item.unitEconomics.status,"FULL_ROMI");
});

test("a mature and financially complete cohort can record a true zero-deal outcome",()=>{
 const item=build({dealFinancialOutcomes:[],leads:[contact],crmFinancialsCompleteThrough:watermark}).listings.get(listingId)!;
 assert.equal(item.financialDealCount,0);
 assert.equal(item.unitEconomics.marginKopecks,0);
 assert.equal(item.unitEconomics.romi,-1);
 assert.equal(item.unitEconomics.status,"FULL_ROMI");
 assert.equal(item.financialEvidence,"MATURED_ZERO_DEALS");
});

test("a mature complete exposure window with no contacts can establish a zero-deal outcome",()=>{
 const item=build({leads:[],dealFinancialOutcomes:[],crmLeadsCompleteThrough:to,crmFinancialsCompleteThrough:watermark}).listings.get(listingId)!;
 assert.equal(item.financialDealCount,0);
 assert.equal(item.unitEconomics.marginKopecks,0);
 assert.equal(item.unitEconomics.romi,-1);
 assert.equal(item.unitEconomics.status,"FULL_ROMI");
 assert.equal(item.financialEvidence,"MATURED_ZERO_DEALS");
});

test("an unlinked financial outcome blocks cohort ROMI even when listing identity is direct",()=>{
 const item=build({dealFinancialOutcomes:[{...finance,leadSourceRecordId:undefined}]}).listings.get(listingId)!;
 assert.notEqual(item.unitEconomics.status,"FULL_ROMI");
 assert.equal(item.financialEvidence,"INCOMPLETE_COHORT");
});

test("a cohort lead without a stable CRM source ID cannot establish FULL_ROMI",()=>{
 const item=build({leads:[{...contact,sourceRecordId:undefined}]}).listings.get(listingId)!;
 assert.notEqual(item.unitEconomics.status,"FULL_ROMI");
});

test("property-inferred financial outcomes cannot establish direct cohort ROMI",()=>{
 const propertyId="00000000-0000-4000-8000-000000000020";
 const propertyLead={...contact,listingId:undefined,propertyId};
 const propertyFinance={...finance,listingId:undefined,propertyId};
 const item=build({
  leads:[propertyLead],dealFinancialOutcomes:[propertyFinance],
  activeListingIdsByProperty:new Map([[propertyId,[listingId]]]),
 }).listings.get(listingId)!;
 assert.notEqual(item.unitEconomics.status,"FULL_ROMI");
});

test("Avito evidence gaps prevent cohort ROMI",()=>{
 const item=build({windows:[
  {...window,id:"w1",from:"2026-10-01T00:00:00.000Z",to:"2026-10-10T00:00:00.000Z"},
  {...window,id:"w2",from:"2026-10-20T00:00:00.000Z",to:"2026-10-30T00:00:00.000Z"},
 ]}).listings.get(listingId)!;
 assert.equal(item.evidenceFrom,undefined);
 assert.notEqual(item.unitEconomics.status,"FULL_ROMI");
});


test("duplicate CRM contact source IDs cannot establish FULL_ROMI", () => {
 const duplicateContact = { ...contact, id: "lead-row-duplicate", personKey: "other-person" };
 const item = build({ leads: [contact, duplicateContact], dealFinancialOutcomes: [] }).listings.get(listingId)!;
 assert.equal(item.financialEvidence, "INCOMPLETE_COHORT");
 assert.notEqual(item.unitEconomics.status, "FULL_ROMI");
});

test("a financial outcome linked to a duplicated CRM source ID is unresolved", () => {
 const duplicateContact = { ...contact, id: "lead-row-duplicate", personKey: "other-person" };
 const item = build({ leads: [contact, duplicateContact] }).listings.get(listingId)!;
 assert.equal(item.financialEvidence, "INCOMPLETE_COHORT");
 assert.notEqual(item.unitEconomics.status, "FULL_ROMI");
});


test("CRM contact source ID duplicated on another listing blocks zero-deal FULL_ROMI", () => {
  const otherListingContact = {
    ...contact, id: "lead-other-listing", listingId: "listing-2",
    personKey: "different-person", sourceRecordId: contact.sourceRecordId,
  };
  const item = build({ leads: [contact, otherListingContact], dealFinancialOutcomes: [] }).listings.get(listingId)!;
  assert.equal(item.financialEvidence, "INCOMPLETE_COHORT");
  assert.notEqual(item.unitEconomics.status, "FULL_ROMI");
});


test("overlapping Avito windows fail closed without throwing during economic snapshot", () => {
 const item=build({windows:[
  {...window,id:"w1",from:"2026-10-01T00:00:00.000Z",to:"2026-10-20T00:00:00.000Z"},
  {...window,id:"w2",from:"2026-10-15T00:00:00.000Z",to:"2026-10-30T00:00:00.000Z"},
 ]}).listings.get(listingId)!;
 assert.equal(item.evidenceFrom,undefined);
 assert.notEqual(item.unitEconomics.status,"FULL_ROMI");
 assert.equal(item.unitEconomics.spendKopecks,undefined);
});


test("property-only deal outcomes for a property with multiple active listings stay ambiguous and uncredited", () => {
 const propertyId="00000000-0000-4000-8000-000000000099";
 const otherListingId="00000000-0000-4000-8000-000000000011";
 const propertyContact={...contact,listingId:undefined,propertyId};
 const propertyFinance={...finance,listingId:undefined,propertyId};
 const snapshot=build({
  listingIds:[listingId,otherListingId],
  windows:[window,{...window,id:"w-other",listingId:otherListingId}],
  leads:[propertyContact],
  dealFinancialOutcomes:[propertyFinance],
  activeListingIdsByProperty:new Map([[propertyId,[listingId,otherListingId]]]),
 });
 for (const id of [listingId,otherListingId]) {
  const item=snapshot.listings.get(id)!;
  assert.notEqual(item.unitEconomics.status,"FULL_ROMI");
  assert.equal(item.dealEconomics,undefined);
  assert.equal(item.financialDealCount,undefined);
 }
 assert.equal(snapshot.financialAttribution.coverage.ambiguous,1);
 assert.equal(snapshot.financialAttribution.coverage.direct,0);
});


test("Avito windows and CRM timestamps are ordered by instants, not timezone string spelling", () => {
 const earlyWindow = {
  ...window, id: "early-offset", from: "2026-10-01T00:00:00.000Z",
  to: "2026-10-01T01:00:00.000Z",
 };
 const lateWindow = {
  ...window, id: "late-offset", from: "2026-09-30T22:00:00.000-03:00",
  to: "2026-09-30T23:00:00.000-03:00",
 };
 const offsetContact = {
  ...contact, occurredAt: "2026-10-01T01:30:00.000Z",
 };
 const offsetFinance = {
  ...finance, occurredAt: "2026-10-01T05:00:00.000Z",
 };
 const item = build({
  windows: [lateWindow, earlyWindow],
  leads: [offsetContact],
  dealFinancialOutcomes: [offsetFinance],
  crmLeadsCompleteThrough: "2026-10-01T02:00:00.000Z",
  crmFinancialsCompleteThrough: watermark,
 }).listings.get(listingId)!;
 assert.equal(item.evidenceFrom, earlyWindow.from);
 assert.equal(item.evidenceTo, lateWindow.to);
 assert.equal(item.financialDealCount, 1);
 assert.equal(item.unitEconomics.status, "FULL_ROMI");
});


test("a deal linked to a QUALIFIED stage instead of the originating CONTACT blocks mature zero-deal ROMI", () => {
 const qualified = { ...contact, stage: "QUALIFIED" as const, sourceRecordId: "qualified-stage" };
 const invalidFinance = { ...finance, leadSourceRecordId: "qualified-stage" };
 const item = build({
  leads: [qualified],
  dealFinancialOutcomes: [invalidFinance],
 }).listings.get(listingId)!;
 assert.equal(item.financialEvidence, "INCOMPLETE_COHORT");
 assert.notEqual(item.unitEconomics.status, "FULL_ROMI");
 assert.equal(item.financialDealCount, undefined);
});


test("a deal linked to a later CONTACT event for the same person remains in the exposure cohort", () => {
 const laterContact = {
  ...contact, id: "lead-row-later", sourceRecordId: "crm-lead-later",
  occurredAt: "2026-10-25T00:00:00.000Z",
 };
 const laterFinance = { ...finance, leadSourceRecordId: "crm-lead-later" };
 const item = build({
  leads: [contact, laterContact],
  dealFinancialOutcomes: [laterFinance],
 }).listings.get(listingId)!;
 assert.equal(item.financialDealCount, 1);
 assert.equal(item.dealEconomics?.marginKopecks, finance.marginKopecks);
 assert.equal(item.unitEconomics.status, "FULL_ROMI");
});


test("financial lead references with mismatched person, chronology, or listing identity block FULL_ROMI", () => {
 const invalidPairs = [
  {
   name: "person identity",
   lead: { ...contact, personKey: "another-person" },
   outcome: finance,
  },
  {
   name: "event chronology",
   lead: { ...contact, occurredAt: "2026-11-16T00:00:00.000Z" },
   outcome: finance,
  },
  {
   name: "listing identity",
   lead: { ...contact, listingId: "another-listing" },
   outcome: finance,
  },
 ] as const;
 for (const scenario of invalidPairs) {
  const item = build({
   leads: [scenario.lead, dealStage],
   dealFinancialOutcomes: [scenario.outcome],
  }).listings.get(listingId)!;
  assert.equal(item.financialEvidence, "INCOMPLETE_COHORT", scenario.name);
  assert.notEqual(item.unitEconomics.status, "FULL_ROMI", scenario.name);
  assert.equal(item.financialDealCount, undefined, scenario.name);
 }
});
