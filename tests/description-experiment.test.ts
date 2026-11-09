import test from "node:test";
import assert from "node:assert/strict";
import { planDescriptionExperiment, type DescriptionExperimentCandidate } from "../src/application/experiments/description-experiment.js";
const candidate=(i:number,overrides:Partial<DescriptionExperimentCandidate>={}):DescriptionExperimentCandidate=>({
 listingId:"00000000-0000-4000-8000-"+String(i).padStart(12,"0"),
 city:"Казань",district:"Центр",propertyType:"apartment",rooms:2,areaSqm:54,priceRub:9000000,
 controlVersionId:"control-"+i,variantVersionId:"variant-"+i,
 controlTitle:"2-комнатная квартира, 54 м²",variantTitle:"2-комнатная квартира, 54 м²",
 controlDescription:"Контрольное описание с подтверждёнными характеристиками квартиры.",
 variantDescription:"Тестовое описание с другим порядком и аргументацией характеристик.",
 photoSetFingerprint:"photos-v1",promotionState:"standard",availabilityState:"available",listingAgeDays:12,
 ...overrides
});
const candidates=(n:number)=>Array.from({length:n},(_,i)=>candidate(i));
test("creates reproducible balanced pairs and isolates description as the only content variable",()=>{
 const first=planDescriptionExperiment("desc-1","fixed-seed",candidates(24));
 const second=planDescriptionExperiment("desc-1","fixed-seed",candidates(24));
 assert.equal(first.status,"READY");assert.equal(first.matchedPairs,12);
 assert.equal(first.controlListings,12);assert.equal(first.variantListings,12);
 assert.deepEqual(first.assignments,second.assignments);
 assert.equal(new Set(first.assignments.map(x=>x.listingId)).size,24);
});
test("rejects title changes, identical descriptions, missing facts and invalid snapshots",()=>{
 const rows=candidates(22);
 rows[0]=candidate(0,{variantTitle:"Другой заголовок"});
 rows[1]=candidate(1,{variantDescription:"Контрольное описание с подтверждёнными характеристиками квартиры."});
 rows[2]=candidate(2,{areaSqm:0});
 rows[3]=candidate(3,{listingAgeDays:-1});
 const result=planDescriptionExperiment("desc-2","seed",rows);
 for(let i=0;i<4;i++)assert.ok(result.excludedListingIds.includes(candidate(i).listingId));
});
test("requires at least ten matched pairs",()=>{
 const result=planDescriptionExperiment("desc-3","seed",candidates(18));
 assert.equal(result.status,"INSUFFICIENT_MATCHED_PAIRS");assert.equal(result.matchedPairs,9);
});
test("pairs only within exact market strata and keeps unknown confounders unknown",()=>{
 const rows=candidates(20);
 rows[19]=candidate(19,{district:"Другой район"});
 const result=planDescriptionExperiment("desc-4","seed",rows);
 assert.equal(result.matchedPairs,9);
 assert.equal(result.status,"INSUFFICIENT_MATCHED_PAIRS");
 const unknown=planDescriptionExperiment("desc-5","seed",candidates(20).map(x=>({...x,photoSetFingerprint:null,promotionState:null,availabilityState:null,listingAgeDays:null})));
 assert.equal(unknown.status,"READY");
 assert.ok(unknown.assignments.every(x=>x.baseline.photoSetFingerprint===null&&x.baseline.promotionState===null&&x.baseline.listingAgeDays===null));
});
test("rejects duplicate listing IDs and overlarge batches",()=>{
 const duplicate=[candidate(1),candidate(1),...candidates(18).slice(2)];
 const result=planDescriptionExperiment("desc-6","seed",duplicate);
 assert.ok(result.excludedListingIds.includes(candidate(1).listingId));
 assert.throws(()=>planDescriptionExperiment("desc-7","seed",candidates(501)));
});
