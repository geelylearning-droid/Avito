import test from "node:test";
import assert from "node:assert/strict";
import type { LearningStore } from "../src/infrastructure/db/learning-contracts.js";
import { planPromotionDoseExperiments } from "../src/application/experiments/promotion-dose-orchestrator.js";

const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const dataset=()=>{
  const properties=Array.from({length:40},(_,i)=>({id:id(i+1),propertyType:"APARTMENT",status:"AVAILABLE" as const,available:true,features:[],advantages:[],disadvantages:[],infrastructureFacts:[],transportFacts:[],targetAudiences:[],provenance:{},createdAt:"2026-10-30T00:00:00Z",updatedAt:"2026-10-30T00:00:00Z"}));
  const items=properties.map((p,i)=>({listing:{id:id(i+1),propertyId:p.id,platform:"avito" as const,state:"ACTIVE" as const,autonomyLevel:"L1" as const,createdAt:"2026-10-30T00:00:00Z",updatedAt:"2026-10-30T00:00:00Z"},currentContent:{id:id(i+100),propertyId:p.id,title:"t",description:"d",sellingPoints:[],claims:[],complianceStatus:"PASSED" as const,createdAt:"2026-10-30T00:00:00Z",updatedAt:"2026-10-30T00:00:00Z"},facts:[]}));
  return {items,properties,windows:[],leads:[]};
};
const fakeStore=(existing:any[])=>{
  const saved:any[]=[];
  return {
    saved,
    listPromotionDoseExperiments:async()=>existing,
    saveDecision:async(d:any)=>saved.push(["decision",d]),
    savePromotionDoseExperiment:async(e:any)=>saved.push(["experiment",e]),
  } as unknown as LearningStore & {saved:any[]};
};

test("does not start another dose experiment while a validated curve is fresh",async()=>{
  const store=fakeStore([{
    id:id(900),decisionId:id(901),scopeKey:"PROPERTY_TYPE:APARTMENT",assignments:[],measurementWindow:{startsAt:"2026-09-20T00:00:00Z",endsAt:"2026-10-23T00:00:00Z"},createdAt:"2026-09-20T00:00:00Z",minimumListingsPerArm:10,status:"VALIDATED",
  }]);
  const created=await planPromotionDoseExperiments({store,dataset:dataset(),now:"2026-10-30T00:00:00Z",policy:{minimumListingsPerArm:10,incrementalSpendKopecks:10000,measurementDays:7}});
  assert.equal(created.length,0);
  assert.equal(store.saved.length,0);
});
