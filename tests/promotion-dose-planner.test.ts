import { strict as assert } from "node:assert";
import test from "node:test";
import { findPromotionDoseCohorts, doseTargets } from "../src/application/experiments/promotion-dose-planner.js";

const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const dataset=(count:number)=>{
  const properties=Array.from({length:count},(_,i)=>({id:id(i+1),propertyType:"APARTMENT",status:"AVAILABLE" as const,available:true,features:[],advantages:[],disadvantages:[],infrastructureFacts:[],transportFacts:[],targetAudiences:[],provenance:{},createdAt:"2026-10-30T00:00:00Z",updatedAt:"2026-10-30T00:00:00Z"}));
  const items=properties.map((p,i)=>({listing:{id:id(i+1),propertyId:p.id,platform:"avito" as const,state:"ACTIVE" as const,autonomyLevel:"L1" as const,createdAt:"2026-10-30T00:00:00Z",updatedAt:"2026-10-30T00:00:00Z"},currentContent:{id:id(i+100),propertyId:p.id,title:"t",description:"d",sellingPoints:[],claims:[],complianceStatus:"PASSED" as const,createdAt:"2026-10-30T00:00:00Z",updatedAt:"2026-10-30T00:00:00Z"},facts:[]}));
  return {items,properties,windows:[],leads:[]};
};

test("creates exact-scope cohort only when four arms have enough independent listings",()=>{
  const cohorts=findPromotionDoseCohorts(dataset(40),{minimumListingsPerArm:10,incrementalSpendKopecks:10000,measurementDays:7});
  assert.deepEqual(cohorts.map(x=>x.scopeKey),["PROPERTY_TYPE:APARTMENT"]);
  assert.equal(cohorts[0]!.listingIds.length,40);
  assert.deepEqual(doseTargets(10000),{CONTROL:0,LOW:10000,MEDIUM:20000,HIGH:30000});
});

test("does not leak across property types and caps the cohort at the required sample",()=>{
  const d=dataset(80);
  d.properties.forEach((p,i)=>{p.propertyType=i<40?"APARTMENT":"STUDIO"});
  const cohorts=findPromotionDoseCohorts(d,{minimumListingsPerArm:10,incrementalSpendKopecks:10000,measurementDays:7});
  assert.deepEqual(cohorts.map(x=>[x.scopeKey,x.listingIds.length]),[["PROPERTY_TYPE:APARTMENT",40],["PROPERTY_TYPE:STUDIO",40]]);
});

test("rejects an undersized cohort",()=>{
  assert.deepEqual(findPromotionDoseCohorts(dataset(39),{minimumListingsPerArm:10,incrementalSpendKopecks:10000,measurementDays:7}),[]);
});
