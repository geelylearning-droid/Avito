import test from "node:test";
import assert from "node:assert/strict";
import { analyzeCompetitorPhotoCohorts, type CompetitorPhotoCohortInput } from "../src/application/competitive-intelligence/competitor-photo-intelligence.js";

function row(index:number,position:number,scene:"LIVING_ROOM"|"FLOORPLAN"|"KITCHEN"="LIVING_ROOM"):CompetitorPhotoCohortInput {
 const listingId="listing-"+index;
 return {listingId,snapshotId:"snapshot-"+index,city:"Казань",district:"Центр",residentialComplex:"ЖК Центральный",propertyType:"apartment",rooms:2,areaSqm:60,priceRub:9000000,
  searchQuery:"2-комнатная квартира центр",searchPosition:position,observedAt:"2026-11-09T10:00:00.000Z",photoCapturedAt:"2026-11-09T10:10:00.000Z",
  photos:[{position:1,fileName:"01.jpg",sha256:"a".repeat(63)+String(index%10),scene,qualityScore:0.8,brightnessScore:0.7,
   clutterScore:0.2,informationScore:0.8,hasTextOverlay:false,hasWatermark:false,width:1600,height:1200,
   visualFeedback:"",modelConfidence:0.9},
   {position:2,fileName:"02.jpg",sha256:"b".repeat(63)+String(index%10),scene:"FLOORPLAN",qualityScore:0.8,
    brightnessScore:0.7,clutterScore:0.1,informationScore:0.9,hasTextOverlay:false,hasWatermark:false,width:1600,height:1200,
    visualFeedback:"",modelConfidence:0.9}]};
}

test("does not create visual-performance conclusions from small samples",()=>{
 const result=analyzeCompetitorPhotoCohorts([row(1,1),row(2,2),row(3,3)]);
 assert.equal(result.length,1);
 assert.equal(result[0]!.evidence,"INSUFFICIENT_DATA");
 assert.equal(result[0]!.groups.length,0);
 assert.ok(result[0]!.limitations.some(x=>x.includes("Меньше 20")));
});

test("compares first-photo and sequence patterns only in a sufficiently aligned cohort",()=>{
 const input=Array.from({length:20},(_,i)=>row(i,i<10?i+1:i+11,i<10?"LIVING_ROOM":"KITCHEN"));
 const result=analyzeCompetitorPhotoCohorts(input)[0]!;
 assert.equal(result.evidence,"REPEATED_OBSERVATION");
 assert.equal(result.groups.length,2);
 assert.equal(result.groups[0]!.label,"HIGHER_OBSERVED_VISIBILITY");
 assert.equal(result.groups[0]!.coverScenes[0]!.scene,"LIVING_ROOM");
 assert.equal(result.groups[1]!.coverScenes[0]!.scene,"KITCHEN");
 assert.ok(result.limitations.some(x=>x.includes("не CTR")));
});

test("requires matching search context and a maximum 30-day observation period",()=>{
 const input=Array.from({length:20},(_,i)=>({...row(i,i+1),observedAt:i===19?"2026-12-20T10:00:00.000Z":"2026-11-09T10:00:00.000Z"}));
 const report=analyzeCompetitorPhotoCohorts(input)[0]!;
 assert.equal(report.evidence,"INSUFFICIENT_DATA");
 assert.ok(report.limitations.some(x=>x.includes("30 дней")));
 assert.equal(analyzeCompetitorPhotoCohorts(input.map((x,i)=>({...x,searchQuery:i===0?"другой запрос":x.searchQuery}))).length,2);
});

test("requires competitor gallery capture to be close to the position observation",()=>{
 const input=Array.from({length:20},(_,i)=>({...row(i,i+1),photoCapturedAt:i===0?"2026-11-12T10:00:00.000Z":"2026-11-09T10:10:00.000Z"}));
 const report=analyzeCompetitorPhotoCohorts(input)[0]!;
 assert.equal(report.evidence,"INSUFFICIENT_DATA");
 assert.equal(report.observationPeriod.photoCaptureAligned,false);
 assert.ok(report.limitations.some(x=>x.includes("24 часов")));
});

test("splits visual cohorts when area or price per square metre is not comparable",()=>{
 const base=Array.from({length:20},(_,i)=>row(i,i+1));
 const changed=base.map((item,i)=>i===19?{...item,areaSqm:100,priceRub:20000000}:item);
 const reports=analyzeCompetitorPhotoCohorts(changed);
 assert.equal(reports.length,2);
 assert.ok(reports.every(report=>report.evidence==="INSUFFICIENT_DATA"));
 assert.ok(reports.some(report=>report.dimensions.medianAreaSqm===100));
});
