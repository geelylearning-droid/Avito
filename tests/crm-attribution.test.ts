import assert from "node:assert/strict";
import test from "node:test";
import type { LeadEvent } from "../src/domain/model.js";
import { attributeCrmOutcome, summarizeAttributionCoverage } from "../src/application/analytics/crm-attribution.js";

const event=(patch:Partial<LeadEvent>={}):LeadEvent=>({
 id:"00000000-0000-4000-8000-000000000001",
 personKey:"person-1",
 stage:"DEAL",
 occurredAt:"2026-10-30T10:00:00Z",
 source:"crm",
 ...patch,
});

test("CRM listing id is direct deterministic attribution",()=>{
 const result=attributeCrmOutcome({event:event({listingId:"listing-1",propertyId:"property-1"})});
 assert.equal(result.status,"DIRECT");
 assert.equal(result.listingId,"listing-1");
 assert.equal(result.confidence,1);
});

test("property can attribute only when exactly one active listing exists",()=>{
 const result=attributeCrmOutcome({
  event:event({propertyId:"property-1"}),
  activeListingIdsByProperty:new Map([["property-1",["listing-1"]]]),
 });
 assert.equal(result.status,"PROPERTY_SINGLETON");
 assert.equal(result.listingId,"listing-1");
 assert.equal(result.confidence,0.8);
});

test("multiple listings fail closed instead of guessing attribution",()=>{
 const result=attributeCrmOutcome({
  event:event({propertyId:"property-1"}),
  activeListingIdsByProperty:new Map([["property-1",["listing-1","listing-2"]]]),
 });
 assert.equal(result.status,"AMBIGUOUS");
 assert.equal(result.listingId,undefined);
 assert.equal(result.confidence,0);
});

test("missing listing and property remains unattributed",()=>{
 const result=attributeCrmOutcome({event:event()});
 assert.equal(result.status,"UNATTRIBUTED");
 assert.equal(result.listingId,undefined);
});

test("coverage makes attribution quality measurable",()=>{
 const coverage=summarizeAttributionCoverage([
  {eventId:"1",listingId:"l1",status:"DIRECT",confidence:1,evidence:[]},
  {eventId:"2",listingId:"l2",status:"PROPERTY_SINGLETON",confidence:0.8,evidence:[]},
  {eventId:"3",status:"AMBIGUOUS",confidence:0,evidence:[]},
  {eventId:"4",status:"UNATTRIBUTED",confidence:0,evidence:[]},
 ]);
 assert.equal(coverage.attributedRate,0.5);
 assert.equal(coverage.directRate,0.25);
 assert.equal(coverage.ambiguous,1);
});
