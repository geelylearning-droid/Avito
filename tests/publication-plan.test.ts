import assert from "node:assert/strict";
import test from "node:test";
import { buildPublicationPlan } from "../src/application/content/publication-plan.js";
const property={id:"p1",propertyType:"apartment",status:"AVAILABLE" as const,available:true,priceKopecks:10_000_000,features:[],advantages:[],disadvantages:[],infrastructureFacts:[],transportFacts:[],targetAudiences:[],provenance:{},createdAt:"2026-10-30T00:00:00Z",updatedAt:"2026-10-30T00:00:00Z"};
const listing={id:"l1",propertyId:"p1",platform:"avito" as const,state:"READY" as const,autonomyLevel:"L2" as const,createdAt:"2026-10-30T00:00:00Z",updatedAt:"2026-10-30T00:00:00Z"};
const content={id:"c1",propertyId:"p1",listingId:"l1",title:"2-комн. квартира, 61 м²",description:"Площадь: 61 м².",sellingPoints:[],claims:[],complianceStatus:"PASSED" as const,createdAt:"2026-10-30T00:00:00Z"};
const media=[{id:"m1",position:0,kind:"PHOTO" as const,width:1600,height:1200}];
test("builds a safe publication intent",()=>{const a=buildPublicationPlan({listing,property,content,media,decisionId:"d1",now:"2026-10-30T10:00:00Z",expiresAt:"2026-10-31T10:00:00Z"});assert.equal(a.preflight.ready,true);assert.ok(a.plan);assert.equal(a.plan!.actionType,"AVITO_PUBLISH_LISTING");assert.equal(a.plan!.requiresApproval,true);assert.ok(a.plan!.idempotencyKey);});
test("does not create an action when preflight fails",()=>{const r=buildPublicationPlan({listing,property:{...property,status:"SOLD",available:false},content,media,decisionId:"d1",now:"2026-10-30T10:00:00Z",expiresAt:"2026-10-31T10:00:00Z"});assert.equal(r.plan,undefined);assert.equal(r.preflight.ready,false);});
