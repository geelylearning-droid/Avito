import test from "node:test";
import assert from "node:assert/strict";
import { planTitleExperiment, evaluateTitleExperiment, type TitleExperimentCandidate, type TitleExperimentMetric } from "../src/application/competitive-intelligence/title-experiment.js";
const candidate=(i:number,overrides:Partial<TitleExperimentCandidate>={}):TitleExperimentCandidate=>({
 listingId:"listing-"+i,city:"Казань",propertyType:"apartment",rooms:2,areaSqm:54,priceRub:9000000,
 controlVersionId:"control-"+i,variantVersionId:"variant-"+i,controlTitle:"2-комнатная квартира, 54 м²",
 variantTitle:"Квартира у парка, 54 м²",controlDescription:"Одинаковое подробное описание",variantDescription:"Одинаковое подробное описание",...overrides
});
const plan=()=>planTitleExperiment("exp-1","fixed-seed",Array.from({length:24},(_,i)=>candidate(i)));
const metric=(a:{listingId:string;arm:"CONTROL"|"VARIANT"},arm:"CONTROL"|"VARIANT",overrides:Partial<TitleExperimentMetric>={}):TitleExperimentMetric=>({
 listingId:a.listingId,arm,assignedAt:"2026-10-01T00:00:00Z",windowFrom:"2026-10-01T00:00:00Z",windowTo:"2026-10-08T00:00:00Z",
 impressions:1000,views:100,contacts:10,qualifiedLeads:4,crmCovered:true,...overrides
});
test("validates experiment identifiers, seed length and candidate batch size",()=>{
 assert.throws(()=>planTitleExperiment("","seed",[candidate(1)]));
 assert.throws(()=>planTitleExperiment("x".repeat(101),"seed",[candidate(1)]));
 assert.throws(()=>planTitleExperiment("exp","seed",Array.from({length:501},(_,i)=>candidate(i))));
});
test("creates reproducible balanced matched pairs and changes title only",()=>{
 const p=plan();assert.equal(p.status,"READY");assert.equal(p.matchedPairs,12);
 assert.equal(p.controlListings,12);assert.equal(p.variantListings,12);
 assert.deepEqual(p.assignments,plan().assignments);
 assert.equal(new Set(p.assignments.map(x=>x.listingId)).size,24);
});
test("excludes candidates when description changes or data is incomplete",()=>{
 const rows=Array.from({length:22},(_,i)=>candidate(i));
 rows[0]={...rows[0]!,variantDescription:"Different description"};
 rows[1]={...rows[1]!,areaSqm:0};
 const p=planTitleExperiment("exp","seed",rows);
 assert.ok(p.excludedListingIds.includes("listing-0"));assert.ok(p.excludedListingIds.includes("listing-1"));
});
test("does not form an experiment with fewer than ten matched pairs",()=>{
 const p=planTitleExperiment("exp","seed",Array.from({length:18},(_,i)=>candidate(i)));
 assert.equal(p.status,"INSUFFICIENT_MATCHED_PAIRS");assert.equal(p.matchedPairs,9);
});
test("requires one complete aligned post-assignment window for every assignment",()=>{
 const p=plan();const metrics=p.assignments.map(a=>metric(a,a.arm));
 const result=evaluateTitleExperiment(p,metrics);
 assert.equal(result.status,"INCONCLUSIVE");
 const invalid=metrics.map((x,i)=>i===0?{...x,windowFrom:"2026-09-30T00:00:00Z"}:x);
 assert.equal(evaluateTitleExperiment(p,invalid).status,"INSUFFICIENT_DATA");
});
test("does not present partial CRM coverage as a complete qualified-lead count",()=>{
 const p=plan();const metrics=p.assignments.map((a,i)=>metric(a,a.arm,i===0?{crmCovered:false,qualifiedLeads:null}:{}));
 const result=evaluateTitleExperiment(p,metrics);
 const uncoveredArm=metrics[0]!.arm;
 assert.equal(result[uncoveredArm==="CONTROL"?"control":"variant"].qualifiedLeads,null);
 assert.equal(result[uncoveredArm==="CONTROL"?"variant":"control"].qualifiedLeads,48);
});
test("rejects windows shorter than seven days",()=>{
 const p=plan();const metrics=p.assignments.map(a=>metric(a,a.arm,{windowTo:"2026-10-06T00:00:00Z"}));
 assert.equal(evaluateTitleExperiment(p,metrics).status,"INSUFFICIENT_DATA");
});
test("reports a statistically strong CTR lift only when contact quality is not worse",()=>{
 const p=plan();const metrics=p.assignments.map(a=>metric(a,a.arm,a.arm==="VARIANT"?{views:250,contacts:25}:{views:100,contacts:10}));
 const result=evaluateTitleExperiment(p,metrics);
 assert.equal(result.status,"VARIANT_SIGNIFICANT");
 assert.ok((result.ctrPValue??1)<0.05);
});
test("does not declare a CTR winner when contact conversion materially declines",()=>{
 const p=plan();const metrics=p.assignments.map(a=>metric(a,a.arm,a.arm==="VARIANT"?{views:250,contacts:10}:{views:100,contacts:10}));
 const result=evaluateTitleExperiment(p,metrics);
 assert.notEqual(result.status,"VARIANT_SIGNIFICANT");
});
