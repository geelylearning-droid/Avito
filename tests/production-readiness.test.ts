import test from "node:test";
import assert from "node:assert/strict";
import { assessProductionReadiness } from "../src/application/agent/production-readiness.js";
const item=(id:string)=>({listing:{id,propertyId:"p",platform:"avito",state:"ACTIVE",autonomyLevel:"L1",createdAt:"x",updatedAt:"x"},currentContent:{}} as any);
test("shadow readiness fails closed without Avito evidence",()=>{
 const r=assessProductionReadiness({capturedAt:"2026-10-30T12:00:00Z",dataset:{items:[item("l")],properties:[],windows:[],leads:[]}});
 assert.equal(r.status,"BLOCKED"); assert.ok(r.blockers.includes("avito_metric_coverage")); assert.ok(r.blockers.includes("spend_evidence"));
});
test("shadow can run with platform evidence while CRM gaps remain visible",()=>{
 const r=assessProductionReadiness({capturedAt:"2026-10-30T12:00:00Z",dataset:{items:[item("l")],properties:[],windows:[{id:"w",listingId:"l",from:"2026-10-01",to:"2026-10-02",source:"avito",capturedAt:"2026-10-30T11:00:00Z",spendKopecks:100}],leads:[]}});
 assert.equal(r.status,"READY_FOR_SHADOW"); assert.equal(r.checks.find(x=>x.key==="crm_events")?.passed,false);
});
test("every active listing needs Avito evidence",()=>{
 const r=assessProductionReadiness({capturedAt:"2026-10-30T12:00:00Z",dataset:{items:[item("a"),item("b")],properties:[],windows:[{id:"w",listingId:"a",from:"1",to:"2",source:"avito",capturedAt:"2026-10-30T11:00:00Z",spendKopecks:1}],leads:[]}});
 assert.equal(r.status,"BLOCKED"); assert.ok(r.blockers.includes("avito_metric_coverage"));
});

test("shadow blocks when one listing has traffic but no spend evidence",()=>{
 const r=assessProductionReadiness({capturedAt:"2026-10-30T12:00:00Z",dataset:{items:[item("a"),item("b")],properties:[],windows:[
  {id:"a",listingId:"a",from:"1",to:"2",source:"avito",capturedAt:"2026-10-30T11:00:00Z",spendKopecks:1},
  {id:"b",listingId:"b",from:"1",to:"2",source:"avito",capturedAt:"2026-10-30T11:00:00Z",views:10}
 ],leads:[]}});
 assert.equal(r.status,"BLOCKED"); assert.ok(r.blockers.includes("spend_evidence"));
});

test("stale complete metrics still block production shadow",()=>{
 const r=assessProductionReadiness({capturedAt:"2026-10-30T12:00:00Z",dataset:{items:[item("a")],properties:[],windows:[{id:"w",listingId:"a",from:"1",to:"2",source:"avito",capturedAt:"2026-10-27T00:00:00Z",spendKopecks:1}],leads:[]}});
 assert.equal(r.status,"BLOCKED"); assert.ok(r.blockers.includes("fresh_avito_capture"));
});

test("gapped Avito windows block production shadow even when spend is present",()=>{
 const r=assessProductionReadiness({capturedAt:"2026-10-30T12:00:00Z",dataset:{items:[item("a")],properties:[],windows:[
  {id:"1",listingId:"a",from:"2026-10-01",to:"2026-10-10",source:"avito",capturedAt:"2026-10-30T11:00:00Z",spendKopecks:1},
  {id:"2",listingId:"a",from:"2026-10-20",to:"2026-10-30",source:"avito",capturedAt:"2026-10-30T11:00:00Z",spendKopecks:1}
 ],leads:[]}});
 assert.equal(r.status,"BLOCKED");assert.ok(r.blockers.includes("continuous_avito_evidence"));
});
