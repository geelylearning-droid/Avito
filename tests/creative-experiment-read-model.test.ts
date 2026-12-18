import test from "node:test";
import assert from "node:assert/strict";
import { buildCreativeExperimentReadModel, summarizeDescriptionExperiment, summarizeTitleExperiment } from "../src/application/experiments/creative-experiment-read-model.js";
import { planTitleExperiment, type TitleExperimentCandidate } from "../src/application/competitive-intelligence/title-experiment.js";
import { planDescriptionExperiment, type DescriptionExperimentCandidate } from "../src/application/experiments/description-experiment.js";

const titleCandidate=(i:number):TitleExperimentCandidate=>({
 listingId:"listing-"+i,city:"Казань",propertyType:"apartment",rooms:2,areaSqm:54,priceRub:9000000,
 controlVersionId:"control-"+i,variantVersionId:"variant-"+i,controlTitle:"2-комнатная квартира, 54 м²",
 variantTitle:"Квартира у парка, 54 м²",controlDescription:"Одинаковый текст",variantDescription:"Одинаковый текст",
});
const descriptionCandidate=(i:number):DescriptionExperimentCandidate=>({
 listingId:"00000000-0000-4000-8000-"+String(i).padStart(12,"0"),city:"Казань",district:"Центр",
 propertyType:"apartment",rooms:2,areaSqm:54,priceRub:9000000,controlVersionId:"control-"+i,variantVersionId:"variant-"+i,
 controlTitle:"2-комнатная квартира, 54 м²",variantTitle:"2-комнатная квартира, 54 м²",
 controlDescription:"Контрольное описание с фактами.",variantDescription:"Тестовое описание с иным порядком фактов.",
 photoSetFingerprint:"photos-v1",promotionState:"standard",availabilityState:"available",listingAgeDays:10,
});
const titlePlan=()=>planTitleExperiment("title-1","seed",Array.from({length:24},(_,i)=>titleCandidate(i)));
const descriptionPlan=()=>planDescriptionExperiment("description-1","seed",Array.from({length:24},(_,i)=>descriptionCandidate(i)));

test("normalizes title experiment as listing-level evidence, never causal evidence",()=>{
 const plan=titlePlan();
 const summary=summarizeTitleExperiment({
  id:"title-1",status:"EVALUATED",plan,plannedAt:"2026-10-01T00:00:00Z",
  startedAt:"2026-10-02T00:00:00Z",evaluatedAt:"2026-10-10T00:00:00Z",
  evaluation:{
   status:"VARIANT_SIGNIFICANT",primaryMetric:"CTR",
   control:{listings:12,impressions:12000,views:1200,contacts:120,qualifiedLeads:40,ctr:0.1,viewToContactRate:0.1},
   variant:{listings:12,impressions:12000,views:1500,contacts:150,qualifiedLeads:42,ctr:0.125,viewToContactRate:0.1},
   ctrLiftPercentagePoints:2.5,ctrRelativeLift:0.25,ctrPValue:0.01,limitations:[],
  },
 });
 assert.equal(summary.component,"TITLE");
 assert.equal(summary.design,"MATCHED_LISTING");
 assert.equal(summary.experimentalUnit,"LISTING");
 assert.equal(summary.evidence,"MATCHED_LISTING_COMPARISON");
 assert.equal(summary.causalClaimAllowed,false);
 assert.equal(summary.metrics?.liftPercentagePoints,2.5);
 assert.equal(summary.assignments.length,24);
});

test("keeps a description experiment observation-only and source unauthenticated",()=>{
 const plan=descriptionPlan();
 const summary=summarizeDescriptionExperiment({
  id:"description-1",status:"CLOSED",plan,plannedAt:"2026-10-01T00:00:00Z",
  startedAt:"2026-10-02T00:00:00Z",closedAt:"2026-10-10T00:00:00Z",
  latestEvaluation:{
   evaluatedAt:"2026-10-11T00:00:00Z",integrity:"VERIFIED",
   result:{
    status:"OBSERVATION_ONLY",causalConclusion:"NOT_ESTABLISHED",primaryMetric:"VIEW_TO_CONTACT_RATE",
    control:{listings:12,views:1200,contacts:120,rate:0.1,qualifiedLeads:null},
    variant:{listings:12,views:1200,contacts:132,rate:0.11,qualifiedLeads:null},
    matchedPairs:12,meanPairedLiftPercentagePoints:1,medianPairedLiftPercentagePoints:1,
    sourceProvenance:{classification:"ARTIFACT_BYTES_VERIFIED",snapshotCount:24,referenceOnlyCount:0,artifactHashDeclaredCount:24,artifactBytesVerifiedCount:24,authenticated:false},
    reasons:[],limitations:[],
   },
  },
 });
 assert.equal(summary.evidence,"OBSERVATION_ONLY");
 assert.equal(summary.causalClaimAllowed,false);
 assert.equal(summary.sourceProvenance?.authenticated,false);
 assert.equal(summary.metrics?.liftPercentagePoints,1);
});

test("refuses to surface description evaluation when audit payload integrity mismatches",()=>{
 const plan=descriptionPlan();
 const summary=summarizeDescriptionExperiment({
  id:"description-2",status:"CLOSED",plan,plannedAt:"2026-10-01T00:00:00Z",
  startedAt:"2026-10-02T00:00:00Z",closedAt:"2026-10-10T00:00:00Z",
  latestEvaluation:{
   evaluatedAt:"2026-10-11T00:00:00Z",integrity:"MISMATCH",
   result:{
    status:"OBSERVATION_ONLY",causalConclusion:"NOT_ESTABLISHED",primaryMetric:"VIEW_TO_CONTACT_RATE",
    control:{listings:12,views:1200,contacts:120,rate:0.1,qualifiedLeads:null},
    variant:{listings:12,views:1200,contacts:132,rate:0.11,qualifiedLeads:null},
    matchedPairs:12,meanPairedLiftPercentagePoints:1,medianPairedLiftPercentagePoints:1,
    sourceProvenance:{classification:"REFERENCE_ONLY",snapshotCount:24,referenceOnlyCount:24,artifactHashDeclaredCount:0,artifactBytesVerifiedCount:0,authenticated:false},
    reasons:[],limitations:[],
   },
  },
 });
 assert.equal(summary.evidence,"NOT_EVALUABLE");
 assert.ok(!summary.metrics);
 assert.equal(summary.sourceProvenance,undefined);
});

test("unified read model sorts experiment families by plan time without changing source semantics",()=>{
 const title=titlePlan(),description=descriptionPlan();
 const rows=buildCreativeExperimentReadModel({
  titles:[{id:"t",status:"PLANNED",plan:title,evaluation:null,plannedAt:"2026-10-01T00:00:00Z",startedAt:null,evaluatedAt:null}],
  descriptions:[{id:"d",status:"PLANNED",plan:description,plannedAt:"2026-10-02T00:00:00Z",startedAt:null,closedAt:null}],
 });
 assert.deepEqual(rows.map(x=>x.id),["d","t"]);
 assert.deepEqual(rows.map(x=>x.component),["DESCRIPTION","TITLE"]);
 assert.ok(rows.every(x=>x.evidence==="NOT_EVALUATED"&&x.causalClaimAllowed===false));
});
