import test from "node:test";
import assert from "node:assert/strict";
import type { LearningStore } from "../src/infrastructure/db/learning-contracts.js";
import { activatePromotionDoseExperimentAfterExecution, collectRunningPromotionDoseEvidence, planPromotionDoseExperiments } from "../src/application/experiments/promotion-dose-orchestrator.js";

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


test("zero-deal assigned listing is retained as zero margin when CRM and finance reconcile",async()=>{
  const listingId=id(1);
  const experiment:any={
    id:id(900),decisionId:id(901),scopeKey:"PROPERTY_TYPE:APARTMENT",
    assignments:[{experimentId:id(900),listingId,arm:"CONTROL",targetSpendKopecks:0,assignedAt:"2026-10-30T00:00:00Z"}],
    measurementWindow:{startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-10-31T00:00:00Z"},
    createdAt:"2026-10-30T00:00:00Z",minimumListingsPerArm:10,status:"RUNNING",
  };
  const observations:any[]=[];
  const store:any={
    listPromotionDoseExperiments:async()=>[experiment],
    savePromotionDoseObservation:async(_experimentId:string,observation:any)=>observations.push(observation),
    getPromotionDoseExperiment:async()=>experiment,
    getPromotionDoseObservations:async()=>observations,
    savePromotionDoseEvaluation:async()=>{},
    savePromotionDoseExperiment:async()=>{},
  };
  await collectRunningPromotionDoseEvidence({
    store,
    now:"2026-10-30T12:00:00Z",
    dataset:{
      items:[],properties:[],leads:[],dealFinancialOutcomes:[],crmFinancialsCompleteThrough:"2026-10-30T12:00:00Z",crmLeadsCompleteThrough:"2026-10-30T12:00:00Z",
      windows:[{id:id(700),listingId,from:"2026-10-30T00:00:00Z",to:"2026-10-30T12:00:00Z",impressions:10,spendKopecks:0,source:"avito",capturedAt:"2026-10-30T12:00:00Z"}],
    },
  });
  assert.equal(observations.length,1);
  assert.equal(observations[0].marginKopecks,0);
});

test("dose evidence excludes listing when CRM deal count is not reconciled to direct finance",async()=>{
  const listingId=id(1);
  const experiment:any={
    id:id(900),decisionId:id(901),scopeKey:"PROPERTY_TYPE:APARTMENT",
    assignments:[{experimentId:id(900),listingId,arm:"CONTROL",targetSpendKopecks:0,assignedAt:"2026-10-30T00:00:00Z"}],
    measurementWindow:{startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-10-31T00:00:00Z"},
    createdAt:"2026-10-30T00:00:00Z",minimumListingsPerArm:10,status:"RUNNING",
  };
  const observations:any[]=[];
  const store:any={
    listPromotionDoseExperiments:async()=>[experiment],
    savePromotionDoseObservation:async(_experimentId:string,observation:any)=>observations.push(observation),
    getPromotionDoseExperiment:async()=>experiment,
    getPromotionDoseObservations:async()=>observations,
    savePromotionDoseEvaluation:async()=>{},
    savePromotionDoseExperiment:async()=>{},
  };
  await collectRunningPromotionDoseEvidence({
    store,
    now:"2026-10-30T12:00:00Z",
    dataset:{
      items:[],properties:[],dealFinancialOutcomes:[],
      leads:[{id:id(800),listingId,personKey:"p1",stage:"DEAL",occurredAt:"2026-10-30T10:00:00Z",source:"crm"}],
      windows:[{id:id(700),listingId,from:"2026-10-30T00:00:00Z",to:"2026-10-30T12:00:00Z",impressions:10,spendKopecks:0,source:"avito",capturedAt:"2026-10-30T12:00:00Z"}],
    },
  });
  assert.equal(observations.length,0);
});


test("dose evidence rejects incomplete or gapped Avito measurement coverage",async()=>{
  const listingId=id(1);
  const experiment:any={
    id:id(900),decisionId:id(901),scopeKey:"PROPERTY_TYPE:APARTMENT",
    assignments:[{experimentId:id(900),listingId,arm:"CONTROL",targetSpendKopecks:0,assignedAt:"2026-10-30T00:00:00Z"}],
    measurementWindow:{startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-10-31T00:00:00Z"},
    createdAt:"2026-10-30T00:00:00Z",minimumListingsPerArm:10,status:"RUNNING",
  };
  const observations:any[]=[];
  const store:any={
    listPromotionDoseExperiments:async()=>[experiment],
    savePromotionDoseObservation:async(_experimentId:string,observation:any)=>observations.push(observation),
    getPromotionDoseExperiment:async()=>experiment,
    getPromotionDoseObservations:async()=>observations,
    savePromotionDoseEvaluation:async()=>{},
    savePromotionDoseExperiment:async()=>{},
  };
  await collectRunningPromotionDoseEvidence({
    store,now:"2026-10-30T12:00:00Z",
    dataset:{items:[],properties:[],leads:[],dealFinancialOutcomes:[],windows:[
      {id:id(701),listingId,from:"2026-10-30T00:00:00Z",to:"2026-10-30T04:00:00Z",impressions:10,spendKopecks:0,source:"avito",capturedAt:"2026-10-30T12:00:00Z"},
      {id:id(702),listingId,from:"2026-10-30T08:00:00Z",to:"2026-10-30T12:00:00Z",impressions:10,spendKopecks:0,source:"avito",capturedAt:"2026-10-30T12:00:00Z"},
    ]},
  });
  assert.equal(observations.length,0);
});


test("dose experiment becomes RUNNING only after confirmed successful execution",async()=>{
  const experiment:any={id:id(900),decisionId:id(901),assignments:[],measurementWindow:{startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-11-06T00:00:00Z"},createdAt:"2026-10-30T00:00:00Z",minimumListingsPerArm:10,status:"PLANNED"};
  const transitions:string[]=[];
  const store:any={
    getPromotionDoseExperiment:async()=>experiment,
    markPromotionDoseExperimentRunning:async(experimentId:string,startedAt:string)=>{transitions.push(experimentId+":"+startedAt);return true;},
  };
  assert.equal(await activatePromotionDoseExperimentAfterExecution({store,experimentId:experiment.id,execution:{result:"UNCERTAIN"},now:"2026-10-30T12:00:00Z"}),false);
  assert.equal(await activatePromotionDoseExperimentAfterExecution({store,experimentId:experiment.id,execution:{result:"FAILED",completedAt:"2026-10-30T10:00:00Z"},now:"2026-10-30T12:00:00Z"}),false);
  assert.equal(transitions.length,0);
  assert.equal(await activatePromotionDoseExperimentAfterExecution({store,experimentId:experiment.id,execution:{result:"SUCCEEDED",completedAt:"2026-10-30T10:00:00Z"},now:"2026-10-30T12:00:00Z"}),false);
  assert.equal(transitions.length,0);
  assert.equal(await activatePromotionDoseExperimentAfterExecution({store,experimentId:experiment.id,execution:{result:"SUCCEEDED",completedAt:"2026-10-30T10:00:00Z",reconciledAt:"2026-10-30T10:05:00Z"},now:"2026-10-30T12:00:00Z"}),true);
  assert.deepEqual(transitions,[experiment.id+":2026-10-30T10:05:00Z"]);
});


test("dose evidence rejects overlapping Avito windows that would double count spend",async()=>{
  const listingId=id(950); const experiment:any={id:id(951),decisionId:id(952),assignments:[{experimentId:id(951),listingId,arm:"CONTROL",targetSpendKopecks:0,assignedAt:"2026-10-30T00:00:00Z"}],measurementWindow:{startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-10-30T12:00:00Z"},createdAt:"2026-10-30T00:00:00Z",minimumListingsPerArm:10,status:"RUNNING"};
  const observations:any[]=[]; const store:any={
    listPromotionDoseExperiments:async()=>[experiment],
    savePromotionDoseObservation:async(_id:string,o:any)=>observations.push(o),
    getPromotionDoseExperiment:async()=>experiment,getPromotionDoseObservations:async()=>observations,
    savePromotionDoseEvaluation:async()=>{},savePromotionDoseExperiment:async()=>{},
  };
  await collectRunningPromotionDoseEvidence({store,now:"2026-10-30T12:00:00Z",dataset:{items:[],properties:[],leads:[],dealFinancialOutcomes:[],windows:[
    {id:id(953),listingId,from:"2026-10-30T00:00:00Z",to:"2026-10-30T08:00:00Z",impressions:10,spendKopecks:100,source:"avito",capturedAt:"2026-10-30T12:00:00Z"},
    {id:id(954),listingId,from:"2026-10-30T06:00:00Z",to:"2026-10-30T12:00:00Z",impressions:10,spendKopecks:100,source:"avito",capturedAt:"2026-10-30T12:00:00Z"},
  ]}});
  assert.equal(observations.length,0);
});


test("dose evidence does not turn missing CRM lead completeness into zero margin",async()=>{
 const listingId=id(1);
 const experiment:any={id:id(905),decisionId:id(906),scopeKey:"PROPERTY_TYPE:APARTMENT",
  assignments:[{experimentId:id(905),listingId,arm:"CONTROL",targetSpendKopecks:0,assignedAt:"2026-10-30T00:00:00Z"}],
  measurementWindow:{startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-10-31T00:00:00Z"},
  createdAt:"2026-10-30T00:00:00Z",minimumListingsPerArm:10,status:"RUNNING"};
 const observations:any[]=[];
 const store:any={listPromotionDoseExperiments:async()=>[experiment],savePromotionDoseObservation:async(_id:string,o:any)=>observations.push(o),
  getPromotionDoseExperiment:async()=>experiment,getPromotionDoseObservations:async()=>observations,
  savePromotionDoseEvaluation:async()=>{},savePromotionDoseExperiment:async()=>{}};
 await collectRunningPromotionDoseEvidence({store,now:"2026-10-30T12:00:00Z",
  dataset:{items:[],properties:[],leads:[],dealFinancialOutcomes:[],crmFinancialsCompleteThrough:"2026-10-30T12:00:00Z",windows:[
   {id:id(907),listingId,from:"2026-10-30T00:00:00Z",to:"2026-10-30T12:00:00Z",impressions:10,spendKopecks:0,source:"avito",capturedAt:"2026-10-30T12:00:00Z"}]}});
 assert.equal(observations.length,0);
});

test("dose evidence does not turn missing CRM finance completeness into zero margin",async()=>{
 const listingId=id(1);
 const experiment:any={id:id(910),decisionId:id(911),scopeKey:"PROPERTY_TYPE:APARTMENT",
  assignments:[{experimentId:id(910),listingId,arm:"CONTROL",targetSpendKopecks:0,assignedAt:"2026-10-30T00:00:00Z"}],
  measurementWindow:{startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-10-31T00:00:00Z"},
  createdAt:"2026-10-30T00:00:00Z",minimumListingsPerArm:10,status:"RUNNING"};
 const observations:any[]=[];
 const store:any={listPromotionDoseExperiments:async()=>[experiment],savePromotionDoseObservation:async(_id:string,o:any)=>observations.push(o),
  getPromotionDoseExperiment:async()=>experiment,getPromotionDoseObservations:async()=>observations,
  savePromotionDoseEvaluation:async()=>{},savePromotionDoseExperiment:async()=>{}};
 await collectRunningPromotionDoseEvidence({store,now:"2026-10-30T12:00:00Z",
  dataset:{items:[],properties:[],leads:[],dealFinancialOutcomes:[],windows:[
   {id:id(912),listingId,from:"2026-10-30T00:00:00Z",to:"2026-10-30T12:00:00Z",impressions:10,spendKopecks:0,source:"avito",capturedAt:"2026-10-30T12:00:00Z"}]}});
 assert.equal(observations.length,0);
});

test("dose evidence accepts directly attributed financial deals without duplicate CRM DEAL-stage events",async()=>{
 const listingId=id(1);
 const experiment:any={id:id(920),decisionId:id(921),scopeKey:"PROPERTY_TYPE:APARTMENT",
  assignments:[{experimentId:id(920),listingId,arm:"LOW",targetSpendKopecks:100,assignedAt:"2026-10-30T00:00:00Z"}],
  measurementWindow:{startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-10-31T00:00:00Z"},
  createdAt:"2026-10-30T00:00:00Z",minimumListingsPerArm:10,status:"RUNNING"};
 const observations:any[]=[];
 const store:any={listPromotionDoseExperiments:async()=>[experiment],savePromotionDoseObservation:async(_id:string,o:any)=>observations.push(o),
  getPromotionDoseExperiment:async()=>experiment,getPromotionDoseObservations:async()=>observations,
  savePromotionDoseEvaluation:async()=>{},savePromotionDoseExperiment:async()=>{}};
 await collectRunningPromotionDoseEvidence({store,now:"2026-10-30T12:00:00Z",
  dataset:{items:[],properties:[],leads:[{id:id(924),listingId,personKey:"p1",stage:"CONTACT",occurredAt:"2026-10-30T09:00:00Z",source:"crm",sourceRecordId:"crm-lead-1"}],crmFinancialsCompleteThrough:"2026-10-30T12:00:00Z",crmLeadsCompleteThrough:"2026-10-30T12:00:00Z",
   dealFinancialOutcomes:[{id:id(922),dealId:"deal-1",listingId,personKey:"p1",leadSourceRecordId:"crm-lead-1",marginKopecks:50000,occurredAt:"2026-10-30T10:00:00Z",source:"crm",sourceRecordId:"crm-deal-1"}],
   windows:[{id:id(923),listingId,from:"2026-10-30T00:00:00Z",to:"2026-10-30T12:00:00Z",impressions:100,spendKopecks:100,source:"avito",capturedAt:"2026-10-30T12:00:00Z"}]}});
 assert.equal(observations.length,1);
 assert.equal(observations[0].marginKopecks,50000);
});

test("dose evidence rejects unresolved financial outcomes instead of dropping them from margin",async()=>{
 const listingId=id(1);
 const experiment:any={id:id(930),decisionId:id(931),scopeKey:"PROPERTY_TYPE:APARTMENT",
  assignments:[{experimentId:id(930),listingId,arm:"LOW",targetSpendKopecks:100,assignedAt:"2026-10-30T00:00:00Z"}],
  measurementWindow:{startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-10-31T00:00:00Z"},
  createdAt:"2026-10-30T00:00:00Z",minimumListingsPerArm:10,status:"RUNNING"};
 const observations:any[]=[];
 const store:any={listPromotionDoseExperiments:async()=>[experiment],savePromotionDoseObservation:async(_id:string,o:any)=>observations.push(o),
  getPromotionDoseExperiment:async()=>experiment,getPromotionDoseObservations:async()=>observations,
  savePromotionDoseEvaluation:async()=>{},savePromotionDoseExperiment:async()=>{}};
 await collectRunningPromotionDoseEvidence({store,now:"2026-10-30T12:00:00Z",
  dataset:{items:[],properties:[],leads:[],crmFinancialsCompleteThrough:"2026-10-30T12:00:00Z",crmLeadsCompleteThrough:"2026-10-30T12:00:00Z",
   dealFinancialOutcomes:[{id:id(932),dealId:"deal-unattributed",personKey:"p1",marginKopecks:50000,occurredAt:"2026-10-30T10:00:00Z",source:"crm",sourceRecordId:"crm-deal-unattributed"}],
   windows:[{id:id(933),listingId,from:"2026-10-30T00:00:00Z",to:"2026-10-30T12:00:00Z",impressions:100,spendKopecks:100,source:"avito",capturedAt:"2026-10-30T12:00:00Z"}]}});
 assert.equal(observations.length,0);
});


test("dose experiment attributes a deal closed after exposure only through its originating lead and waits for maturation",async()=>{
 const listingId=id(1); const experiment:any={id:id(960),decisionId:id(961),scopeKey:"scope",assignments:[{experimentId:id(960),listingId,arm:"LOW",targetSpendKopecks:100,assignedAt:"2026-10-30T00:00:00Z"}],measurementWindow:{startsAt:"2026-10-30T00:00:00Z",endsAt:"2026-10-31T00:00:00Z"},createdAt:"2026-10-30T00:00:00Z",minimumListingsPerArm:10,status:"RUNNING"};
 const observations:any[]=[]; const store:any={listPromotionDoseExperiments:async()=>[experiment],savePromotionDoseObservation:async(_id:string,o:any)=>observations.push(o),getPromotionDoseExperiment:async()=>experiment,getPromotionDoseObservations:async()=>observations,savePromotionDoseEvaluation:async()=>{},savePromotionDoseExperiment:async()=>{}};
 const dataset:any={items:[],properties:[],leads:[{id:id(962),listingId,personKey:"p-late",stage:"CONTACT",occurredAt:"2026-10-30T10:00:00Z",source:"crm",sourceRecordId:"lead-origin"}],dealFinancialOutcomes:[{id:id(963),dealId:"deal-late",listingId,personKey:"p-late",leadSourceRecordId:"lead-origin",marginKopecks:500000,occurredAt:"2027-01-15T10:00:00Z",source:"crm",sourceRecordId:"deal-origin"}],crmFinancialsCompleteThrough:"2027-01-29T00:00:00Z",crmLeadsCompleteThrough:"2026-10-31T00:00:00Z",windows:[{id:id(964),listingId,from:"2026-10-30T00:00:00Z",to:"2026-10-31T00:00:00Z",impressions:100,spendKopecks:100,source:"avito",capturedAt:"2026-10-31T00:00:00Z"}]};
 await collectRunningPromotionDoseEvidence({store,dataset,now:"2026-01-01T00:00:00Z"});
 assert.equal(observations.length,0);
 await collectRunningPromotionDoseEvidence({store,dataset,now:"2027-01-29T00:00:00Z"});
 assert.equal(observations.length,1);
 assert.equal(observations[0].observedAt,"2026-10-31T00:00:00Z");
 assert.equal(observations[0].marginKopecks,500000);
});


test("does not keep retrying an insufficient experiment beyond the 30-day post-maturation grace",async()=>{
 const experiment:any={id:id(970),decisionId:id(971),scopeKey:"scope",assignments:[],measurementWindow:{startsAt:"2026-09-01T00:00:00Z",endsAt:"2026-09-08T00:00:00Z"},createdAt:"2026-09-01T00:00:00Z",minimumListingsPerArm:10,status:"INSUFFICIENT_DATA"};
 let evaluated=false;
 const store:any={listPromotionDoseExperiments:async()=>[experiment],getPromotionDoseExperiment:async()=>experiment,getPromotionDoseObservations:async()=>[],savePromotionDoseEvaluation:async()=>{evaluated=true;},savePromotionDoseExperiment:async()=>{evaluated=true;}};
 const result=await collectRunningPromotionDoseEvidence({store,dataset:{items:[],properties:[],windows:[],leads:[]},now:"2027-01-10T00:00:00Z"});
 assert.deepEqual(result,[]);
 assert.equal(evaluated,false);
});


test("dose evidence compares measurement boundaries by instant across timezone offsets", async () => {
 const listingId = id(1);
 const experiment: any = {
  id: id(980), decisionId: id(981), scopeKey: "scope",
  assignments: [{ experimentId: id(980), listingId, arm: "CONTROL", targetSpendKopecks: 0, assignedAt: "2026-10-30T00:00:00Z" }],
  measurementWindow: { startsAt: "2026-10-30T00:00:00.000+02:00", endsAt: "2026-10-31T00:00:00.000+02:00" },
  createdAt: "2026-10-30T00:00:00Z", minimumListingsPerArm: 10, status: "RUNNING",
 };
 const observations: any[] = [];
 const store: any = {
  listPromotionDoseExperiments: async () => [experiment],
  savePromotionDoseObservation: async (_id: string, observation: any) => observations.push(observation),
  getPromotionDoseExperiment: async () => experiment,
  getPromotionDoseObservations: async () => observations,
  savePromotionDoseEvaluation: async () => {},
  savePromotionDoseExperiment: async () => {},
 };
 await collectRunningPromotionDoseEvidence({
  store,
  now: "2026-10-30T12:00:00.000Z",
  dataset: {
   items: [], properties: [], leads: [], dealFinancialOutcomes: [],
   crmFinancialsCompleteThrough: "2026-10-30T12:00:00.000Z",
   crmLeadsCompleteThrough: "2026-10-30T12:00:00.000Z",
   windows: [{
    id: id(982), listingId, from: "2026-10-29T22:00:00.000Z", to: "2026-10-30T12:00:00.000Z",
    impressions: 100, spendKopecks: 0, source: "avito", capturedAt: "2026-10-30T12:00:00.000Z",
   }],
  },
 });
 assert.equal(observations.length, 1);
 assert.equal(observations[0].impressions, 100);
 assert.equal(observations[0].spendKopecks, 0);
});
