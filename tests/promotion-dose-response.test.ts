import test from "node:test";
import assert from "node:assert/strict";
import { buildPromotionDoseExperiment, evaluatePromotionDoseExperiment } from "../src/application/experiments/promotion-dose-response.js";

const ids=(p:string,n:number)=>Array.from({length:n},(_,i)=>p+"-"+i);
const targets={CONTROL:0,LOW:10000,MEDIUM:20000,HIGH:30000};

function observationsFor(experiment:ReturnType<typeof buildPromotionDoseExperiment>){
 return experiment.assignments.map(a=>({listingId:a.listingId,arm:a.arm,spendKopecks:targets[a.arm],impressions:{CONTROL:0,LOW:100,MEDIUM:180,HIGH:240}[a.arm],marginKopecks:10000,observedAt:"2026-11-06T00:00:00Z" as const}));
}

test("randomly assigns a stable four-arm dose experiment",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"d",listingIds:ids("l",1000),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 assert.equal(new Set(e.assignments.map(a=>a.arm)).size,4);
 assert.equal(e.assignments.length,40);
});

test("refuses to validate without enough independent listings",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"d",listingIds:ids("l",1000),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 const result=evaluatePromotionDoseExperiment(e,observationsFor(e).slice(0,20),"2026-11-06T00:00:00Z");
 assert.equal(result.status,"INSUFFICIENT_DATA");assert.equal(result.causalEligible,false);
});

test("produces a causal diminishing-return curve only after the window closes",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"d",listingIds:ids("l",1000),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 const result=evaluatePromotionDoseExperiment(e,observationsFor(e),"2026-11-06T00:00:00Z");
 assert.equal(result.status,"VALIDATED");assert.equal(result.confidence,"HIGH");assert.equal(result.causalEligible,true);
 assert.equal(result.segments.length,3);assert.equal(result.segments.length,3);assert.ok(result.segments[0]!.impressionsPerRuble > result.segments[1]!.impressionsPerRuble);assert.ok(result.segments[1]!.impressionsPerRuble > result.segments[2]!.impressionsPerRuble);assert.equal(result.diminishingReturns,true);
});

test("rejects a dose design whose realized spend order is not increasing",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"d",listingIds:ids("l",1000),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 const obs=observationsFor(e).map(o=>o.arm==="HIGH"?{...o,spendKopecks:5000}:o);
 const result=evaluatePromotionDoseExperiment(e,obs,"2026-11-06T00:00:00Z");
 assert.equal(result.status,"REJECTED");assert.equal(result.causalEligible,false);
});


test("rejects contaminated observations that contradict randomized assignment",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"d",listingIds:ids("l",1000),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 const a=e.assignments[0]!;
 const wrong=a.arm==="HIGH"?"LOW":"HIGH";
 const result=evaluatePromotionDoseExperiment(e,[{listingId:a.listingId,arm:wrong,spendKopecks:10000,impressions:100,marginKopecks:1000,observedAt:"2026-11-06T00:00:00Z"}],"2026-11-06T00:00:00Z");
 assert.equal(result.status,"REJECTED");assert.equal(result.causalEligible,false);
});
