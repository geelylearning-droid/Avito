import assert from "node:assert/strict";
import test from "node:test";
import type { PlatformMetricWindow } from "../src/domain/model.js";
import { buildFunnel } from "../src/application/analytics/funnel.js";

function window(input: Partial<PlatformMetricWindow> & Pick<PlatformMetricWindow, "id" | "source">): PlatformMetricWindow {
  return {
    listingId: "listing-1",
    from: "2026-10-01T00:00:00.000Z",
    to: "2026-10-02T00:00:00.000Z",
    capturedAt: "2026-10-02T01:00:00.000Z",
    ...input,
  };
}

test("same-period observations from different sources are not added together", () => {
  const result = buildFunnel("listing-1", [
    window({ id: "avito", source: "avito", impressions: 100, views: 20, contacts: 4, spendKopecks: 500 }),
    window({ id: "crm", source: "crm", impressions: 100, views: 20, contacts: 4, spendKopecks: 500, qualifiedLeads: 2 }),
  ], []);

  assert.equal(result.impressions, 100);
  assert.equal(result.views, 20);
  assert.equal(result.contacts, 4);
  assert.equal(result.spendKopecks, 500);
  assert.equal(result.qualifiedLeads, 2);
});

test("CRM events override metric-window lead counts", () => {
  const result = buildFunnel("listing-1", [
    window({ id: "crm", source: "crm", qualifiedLeads: 8 }),
  ], [{
    id: "lead-1", listingId: "listing-1", propertyId: "property-1",
    personKey: "person-1", stage: "QUALIFIED", occurredAt: "2026-10-01T12:00:00.000Z", source: "crm",
  }]);

  assert.equal(result.qualifiedLeads, undefined);
});

test("overlapping windows from the same source remain invalid", () => {
  assert.throws(() => buildFunnel("listing-1", [
    window({ id: "one", source: "avito", impressions: 100 }),
    window({ id: "two", source: "avito", from: "2026-10-01T12:00:00.000Z", to: "2026-10-03T00:00:00.000Z", impressions: 120 }),
  ], []), /Overlapping metric windows/);
});


test("property-scoped CRM stages count only with one active listing", () => {
  const lead = {
    id:"lead-property", propertyId:"property-1", personKey:"person-1",
    stage:"QUALIFIED" as const, occurredAt:"2026-10-01T12:00:00.000Z", source:"crm" as const,
  };
  const singleton = buildFunnel("listing-1", [], [lead], new Map([["property-1",["listing-1"]]]));
  assert.equal(singleton.qualifiedLeads,undefined);

  const ambiguous = buildFunnel("listing-1", [], [lead], new Map([["property-1",["listing-1","listing-2"]]]));
  assert.equal(ambiguous.qualifiedLeads,undefined);
});

test("explicit CRM listing id never falls back to property attribution", () => {
  const lead = {
    id:"lead-explicit", propertyId:"property-1", listingId:"listing-2", personKey:"person-1",
    stage:"DEAL" as const, occurredAt:"2026-10-01T12:00:00.000Z", source:"crm" as const,
  };
  const result = buildFunnel("listing-1", [], [lead], new Map([["property-1",["listing-1"]]]));
  assert.equal(result.deals,undefined);
});


test("qualified leads and pipeline stages are attributed to exact originating CONTACT events",()=>{
 const contact={id:"contact",listingId:"listing-1",personKey:"person-1",stage:"CONTACT" as const,
  occurredAt:"2026-10-01T10:00:00Z",source:"crm" as const,sourceRecordId:"crm-contact-1"};
 const qualified={id:"qualified",listingId:"listing-1",personKey:"person-1",stage:"QUALIFIED" as const,
  occurredAt:"2026-10-02T10:00:00Z",source:"crm" as const,sourceRecordId:"crm-qualified-1",
  originatingContactSourceRecordId:"crm-contact-1"};
 const viewing={...qualified,id:"viewing",sourceRecordId:"crm-viewing-1",stage:"VIEWING" as const,
  occurredAt:"2026-10-03T10:00:00Z"};
 const result=buildFunnel("listing-1",[],[contact,qualified,viewing]);
 assert.equal(result.qualifiedLeads,1);
 assert.deepEqual(result.contactCohort,{
  contacts:1,qualified:1,viewings:1,reservations:0,deals:0,lost:0,
  unlinkedContactEvents:0,unlinkedStageEvents:0,invalidLinkedStageEvents:0,linkIntegrityComplete:true,
 });
});

test("pipeline stage events without originating contact links block cohort-qualified lead counts",()=>{
 const contact={id:"contact",listingId:"listing-1",personKey:"person-1",stage:"CONTACT" as const,
  occurredAt:"2026-10-01T10:00:00Z",source:"crm" as const,sourceRecordId:"crm-contact-1"};
 const qualified={id:"qualified",listingId:"listing-1",personKey:"person-1",stage:"QUALIFIED" as const,
  occurredAt:"2026-10-02T10:00:00Z",source:"crm" as const,sourceRecordId:"crm-qualified-1"};
 const result=buildFunnel("listing-1",[],[contact,qualified]);
 assert.equal(result.qualifiedLeads,undefined);
 assert.equal(result.viewings,undefined);
 assert.equal(result.reservations,undefined);
 assert.equal(result.deals,undefined);
 assert.equal(result.contactCohort?.linkIntegrityComplete,false);
 assert.equal(result.contactCohort?.unlinkedStageEvents,1);
});
