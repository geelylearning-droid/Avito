import assert from "node:assert/strict";
import test from "node:test";
import { preflightPublication } from "../src/application/content/publication-preflight.js";

const baseProperty = {
  id:"p1", propertyType:"apartment", status:"AVAILABLE" as const, available:true,
  priceKopecks:10_000_000, features:[], advantages:[], disadvantages:[],
  infrastructureFacts:[], transportFacts:[], targetAudiences:[], provenance:{},
  createdAt:"2026-10-30T00:00:00Z", updatedAt:"2026-10-30T00:00:00Z",
};
const baseListing = {
  id:"l1", propertyId:"p1", platform:"avito" as const, state:"DRAFT" as const,
  autonomyLevel:"L1" as const, createdAt:"2026-10-30T00:00:00Z", updatedAt:"2026-10-30T00:00:00Z",
};
const content = {
  id:"c1", propertyId:"p1", title:"2-комн. квартира, 61 м²",
  description:"Площадь: 61 м².", sellingPoints:[], claims:[],
  complianceStatus:"PASSED" as const, createdAt:"2026-10-30T00:00:00Z",
};
const media = [{id:"m1",position:0,kind:"PHOTO" as const,width:1600,height:1200}];

test("clean publication preflight is ready",()=>{
  assert.deepEqual(preflightPublication({listing:baseListing,property:baseProperty,content,media}),{ready:true,blockers:[],warnings:[]});
});
test("preflight blocks unavailable property and missing price",()=>{
  const result=preflightPublication({
    listing:baseListing,
    property:{...baseProperty,status:"SOLD",available:false,priceKopecks:undefined},
    content,media,
  });
  assert.deepEqual(result.blockers,["property_unavailable","price_missing"]);
  assert.equal(result.ready,false);
});
test("preflight blocks noncompliant content and invalid media",()=>{
  const result=preflightPublication({
    listing:baseListing,
    property:baseProperty,
    content:{...content,complianceStatus:"REVIEW"},
    media:[{id:"m1",position:0,kind:"PHOTO" as const,width:0,height:1200}],
  });
  assert.deepEqual(result.blockers,["content_not_compliant","media_invalid"]);
  assert.equal(result.ready,false);
});
test("existing external item is a warning, not a blocker",()=>{
  const result=preflightPublication({
    listing:{...baseListing,externalItemId:"123"},
    property:baseProperty,content,media,
  });
  assert.equal(result.ready,true);
  assert.match(result.warnings[0]!,/внешний ID/);
});
