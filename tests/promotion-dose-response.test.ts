import test from "node:test";
import assert from "node:assert/strict";
import { buildPromotionDoseExperiment, evaluatePromotionDoseExperiment } from "../src/application/experiments/promotion-dose-response.js";

const ids=(n:number)=>Array.from({length:n},(_,i)=>"listing-"+i);
const targets={CONTROL:0,LOW:10000,MEDIUM:20000,HIGH:30000};

test("builds a four-arm randomized promotion dose experiment",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"decision-1",listingIds:ids(40),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 assert.equal(e.assignments.length,40);
 assert.ok(e.assignments.every(a=>a.experimentId===e.id));
 const counts=Object.fromEntries(["CONTROL","LOW","MEDIUM","HIGH"].map(arm=>[arm,e.assignments.filter(a=>a.arm===arm).length]));
 assert.deepEqual(counts,{CONTROL:10,LOW:10,MEDIUM:10,HIGH:10});
});

test("fails closed when dose experiment lacks independent evidence",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"decision-2",listingIds:ids(40),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 const result=evaluatePromotionDoseExperiment(e,[],"2026-11-06T00:00:00Z");
 assert.equal(result.status,"INSUFFICIENT_DATA");
 assert.equal(result.causalEligible,false);
});



test("uses the latest cumulative observation per listing instead of double-counting snapshots",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"decision-3",listingIds:ids(40),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 const first=e.assignments.map(a=>({listingId:a.listingId,arm:a.arm,spendKopecks:targets[a.arm],impressions:100,marginKopecks:1000,observedAt:"2026-11-01T00:00:00Z" as const}));
 const last=e.assignments.map(a=>({listingId:a.listingId,arm:a.arm,spendKopecks:targets[a.arm],impressions:200,marginKopecks:2000,observedAt:"2026-11-06T00:00:00Z" as const}));
 const result=evaluatePromotionDoseExperiment(e,[...first,...last],"2026-11-06T00:00:00Z");
 assert.equal(result.arms.CONTROL.meanImpressions,200);
 assert.equal(result.arms.CONTROL.meanMarginKopecks,2000);
});

test("does not grant causal eligibility from monotonicity alone",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"decision-4",listingIds:ids(40),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 const observations=e.assignments.map(a=>{const n=Number(a.listingId.split("-")[1]);const base={CONTROL:1000,LOW:1100,MEDIUM:1200,HIGH:1300}[a.arm];return{listingId:a.listingId,arm:a.arm,spendKopecks:targets[a.arm],impressions:base+((n%10)-5)*1000,marginKopecks:1000,observedAt:"2026-11-06T00:00:00Z" as const};});
 const result=evaluatePromotionDoseExperiment(e,observations,"2026-11-06T00:00:00Z");
 assert.notEqual(result.causalEligible,true);
});


test("balanced randomization preserves the minimum sample in every arm with surplus listings",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"decision-balanced",listingIds:ids(43),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 for(const arm of ["CONTROL","LOW","MEDIUM","HIGH"] as const) assert.ok(e.assignments.filter(a=>a.arm===arm).length>=10);
});


test("rejects observations from an unassigned listing",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"decision-extra",listingIds:ids(40),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 const extra={listingId:"unassigned-listing",arm:"CONTROL" as const,spendKopecks:0,impressions:1,marginKopecks:1,observedAt:"2026-11-06T00:00:00Z" as const};
 const result=evaluatePromotionDoseExperiment(e,[extra],"2026-11-06T00:00:00Z");
 assert.equal(result.status,"REJECTED");
 assert.equal(result.causalEligible,false);
});


test("rejects causal evidence when realized spend drifts from randomized dose",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"decision-spend-drift",listingIds:ids(40),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 const observations=e.assignments.map(a=>({listingId:a.listingId,arm:a.arm,spendKopecks:a.targetSpendKopecks,impressions:100,marginKopecks:1000,observedAt:"2026-11-06T00:00:00Z" as const}));
 observations[0]={...observations[0]!,spendKopecks:observations[0]!.spendKopecks+1};
 const result=evaluatePromotionDoseExperiment(e,observations,"2026-11-06T00:00:00Z");
 assert.equal(result.status,"REJECTED");
 assert.equal(result.causalEligible,false);
 assert.match(result.limitations[0]!,/spend/);
});


test("validates only when the lower confidence bound of incremental margin exceeds incremental spend",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"decision-profitable",listingIds:ids(40),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 const marginByArm={CONTROL:0,LOW:100000,MEDIUM:250000,HIGH:450000};
 const impressionsByArm={CONTROL:0,LOW:100,MEDIUM:250,HIGH:450};
 const observations=e.assignments.map(a=>({listingId:a.listingId,arm:a.arm,spendKopecks:a.targetSpendKopecks,impressions:impressionsByArm[a.arm],marginKopecks:marginByArm[a.arm],observedAt:"2026-11-06T00:00:00Z"}));
 const result=evaluatePromotionDoseExperiment(e,observations,"2027-02-04T00:00:00Z");
 assert.equal(result.status,"VALIDATED");
 assert.equal(result.causalEligible,true);
});

test("retains causal evidence for loss-making dose steps so the forecaster can stop at the right tier",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"decision-unprofitable",listingIds:ids(40),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 const marginByArm={CONTROL:0,LOW:5000,MEDIUM:10000,HIGH:15000};
 const impressionsByArm={CONTROL:0,LOW:100,MEDIUM:250,HIGH:450};
 const observations=e.assignments.map(a=>({listingId:a.listingId,arm:a.arm,spendKopecks:a.targetSpendKopecks,impressions:impressionsByArm[a.arm],marginKopecks:marginByArm[a.arm],observedAt:"2026-11-06T00:00:00Z"}));
 const result=evaluatePromotionDoseExperiment(e,observations,"2027-02-04T00:00:00Z");
 assert.equal(result.status,"VALIDATED");
 assert.equal(result.causalEligible,true);
 assert.ok(result.segments.every(segment=>segment.incrementalMarginLowerBoundKopecks!==undefined));
 assert.ok(result.segments.every(segment=>segment.economicallyPositive===false));
});

test("uses a conservative small-sample confidence bound when margin variance is high",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"decision-variance",listingIds:ids(40),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 const observations=e.assignments.map(a=>{const i=Number(a.listingId.split("-")[1]);const armIndex={CONTROL:0,LOW:1,MEDIUM:2,HIGH:3}[a.arm];return{listingId:a.listingId,arm:a.arm,spendKopecks:a.targetSpendKopecks,impressions:armIndex*100,marginKopecks:armIndex*100000+(i%2===0?150000:-150000),observedAt:"2026-11-06T00:00:00Z"};});
 const result=evaluatePromotionDoseExperiment(e,observations,"2026-11-06T00:00:00Z");
 assert.notEqual(result.causalEligible,true);
});


test("does not validate a completed experiment from stale interim snapshots",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"decision-stale-final",listingIds:ids(40),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 const observations=e.assignments.map(a=>({listingId:a.listingId,arm:a.arm,spendKopecks:targets[a.arm],impressions:{CONTROL:0,LOW:100,MEDIUM:250,HIGH:450}[a.arm],marginKopecks:{CONTROL:0,LOW:100000,MEDIUM:250000,HIGH:450000}[a.arm],observedAt:"2026-11-05T23:00:00Z"}));
 const result=evaluatePromotionDoseExperiment(e,observations,"2026-11-07T00:00:00Z");
 assert.equal(result.status,"INSUFFICIENT_DATA");
 assert.equal(result.causalEligible,false);
 assert.ok(Object.values(result.arms).every(arm=>arm.listings===0));
});

test("requires every randomized arm to have a common final-boundary snapshot",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"decision-mixed-final",listingIds:ids(40),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 const finalSeen=new Set<string>();
 const observations=e.assignments.map(a=>{const final=!finalSeen.has(a.arm);finalSeen.add(a.arm);return{listingId:a.listingId,arm:a.arm,spendKopecks:targets[a.arm],impressions:{CONTROL:0,LOW:100,MEDIUM:250,HIGH:450}[a.arm],marginKopecks:{CONTROL:0,LOW:100000,MEDIUM:250000,HIGH:450000}[a.arm],observedAt:final?"2026-11-06T00:00:00Z":"2026-11-05T23:00:00Z"};});
 const result=evaluatePromotionDoseExperiment(e,observations,"2026-11-07T00:00:00Z");
 assert.equal(result.status,"INSUFFICIENT_DATA");
 assert.equal(result.causalEligible,false);
 assert.ok(Object.values(result.arms).every(arm=>arm.listings===1));
});


test("does not finalize a dose curve before the financial maturation window closes",()=>{
 const e=buildPromotionDoseExperiment({decisionId:"decision-not-mature",listingIds:ids(40),targetSpendsKopecks:targets,startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z",createdAt:"2026-10-30T00:00:00Z"});
 const observations=e.assignments.map(a=>({listingId:a.listingId,arm:a.arm,spendKopecks:targets[a.arm],impressions:{CONTROL:0,LOW:100,MEDIUM:250,HIGH:450}[a.arm],marginKopecks:{CONTROL:0,LOW:100000,MEDIUM:250000,HIGH:450000}[a.arm],observedAt:"2026-11-06T00:00:00Z"}));
 const result=evaluatePromotionDoseExperiment(e,observations,"2026-12-01T00:00:00Z");
 assert.equal(result.status,"INSUFFICIENT_DATA");
 assert.equal(result.causalEligible,false);
});
