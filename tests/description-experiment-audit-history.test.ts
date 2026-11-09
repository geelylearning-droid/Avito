import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {PostgresDescriptionExperimentStore} from "../src/infrastructure/db/postgres-description-experiment-store.js";
import type {DescriptionExperimentEvaluation,DescriptionExperimentMetricSnapshot} from "../src/application/experiments/description-experiment-evaluation.js";

const snapshot=(listingId:string):DescriptionExperimentMetricSnapshot=>({
 listingId,arm:"CONTROL",contentVersionId:"version-1",windowFrom:"2026-10-01T00:00:00Z",windowTo:"2026-10-08T00:00:00Z",
 capturedAt:"2026-10-09T00:00:00Z",source:"MANUAL_VERIFIED",sourceReference:"verified-export-row",complete:true,views:100,contacts:8,qualifiedLeads:null
});
const canonical=(v:any):string=>v===null||typeof v!=="object"?(JSON.stringify(v)??"null"):Array.isArray(v)?"["+v.map(canonical).join(",")+"]":"{"+Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>JSON.stringify(k)+":"+canonical(v[k])).join(",")+"}";
const digest=(v:unknown)=>createHash("sha256").update(canonical(v),"utf8").digest("hex");
const evaluation:DescriptionExperimentEvaluation={
 status:"NOT_EVALUABLE",causalConclusion:"NOT_ESTABLISHED",primaryMetric:"VIEW_TO_CONTACT_RATE",
 control:{listings:0,views:0,contacts:0,rate:null,qualifiedLeads:null},
 variant:{listings:0,views:0,contacts:0,rate:null,qualifiedLeads:null},
 matchedPairs:0,meanPairedLiftPercentagePoints:null,medianPairedLiftPercentagePoints:null,sourceProvenance:{classification:"REFERENCE_ONLY",snapshotCount:0,referenceOnlyCount:0,artifactHashDeclaredCount:0,artifactBytesVerifiedCount:0,authenticated:false},reasons:["Insufficient evidence"],limitations:["Insufficient evidence"]
};

test("records submitted snapshots and evaluation atomically with a SHA-256 input digest",async()=>{
 const statements:Array<{sql:string;params?:unknown[]}>=[];
 const client={
  query:async(sql:string,params?:unknown[])=>{statements.push({sql,params});
   if(sql.includes("SELECT status FROM description_experiments"))return {rows:[{status:"CLOSED"}]};
   if(sql.includes("INSERT INTO description_experiment_evaluations"))return {rows:[{evaluated_at:"2026-10-09T12:00:00.000Z"}]};
   return {rows:[]};
  },release:()=>{}
 };
 const db={connect:async()=>client,query:async()=>({rows:[]})};
 const store=new PostgresDescriptionExperimentStore(db as any);
 const result=await store.recordEvaluation("experiment-1",[snapshot("listing-1"),snapshot("listing-2")],evaluation);
 assert.equal(result.status,"NOT_EVALUABLE");
 assert.equal(result.snapshotCount,2);
 assert.match(result.inputSha256,/^[a-f0-9]{64}$/);
 assert.equal(statements.filter(x=>x.sql.includes("INSERT INTO description_experiment_metric_snapshots")).length,2);
 assert.ok(statements.some(x=>x.sql==="COMMIT"));
 assert.ok(!statements.some(x=>/UPDATE|DELETE/i.test(x.sql)));
});

test("refuses to append an evaluation while the experiment is not closed",async()=>{
 const statements:string[]=[];
 const client={query:async(sql:string)=>{statements.push(sql);if(sql.includes("SELECT status FROM description_experiments"))return {rows:[{status:"RUNNING"}]};return {rows:[]};},release:()=>{}};
 const store=new PostgresDescriptionExperimentStore({connect:async()=>client,query:async()=>({rows:[]})} as any);
 await assert.rejects(()=>store.recordEvaluation("experiment-1",[snapshot("listing-1")],evaluation),/только для закрытого эксперимента/);
 assert.ok(statements.includes("ROLLBACK"));
 assert.ok(!statements.some(x=>x.includes("INSERT INTO description_experiment_evaluations")));
});

test("loads evaluation history together with the exact stored snapshot payloads",async()=>{
 const stored=snapshot("listing-1");
 const db={query:async(sql:string)=>{
  if(sql.includes("FROM description_experiment_evaluations"))return {rows:[{id:"audit-1",evaluated_at:"2026-10-09T12:00:00.000Z",input_sha256:digest([stored]),snapshot_count:1,result:evaluation}]};
  if(sql.includes("FROM description_experiment_metric_snapshots"))return {rows:[{snapshot:stored}]};
  return {rows:[]};
 }};
 const store=new PostgresDescriptionExperimentStore(db as any);
 const history=await store.evaluationHistory("experiment-1");
 assert.equal(history.length,1);
 assert.equal(history[0]!.id,"audit-1");
 assert.deepEqual(history[0]!.snapshots,[stored]);
 assert.equal(history[0]!.result.status,"NOT_EVALUABLE");
 assert.equal(history[0]!.integrity,"VERIFIED");
});

test("marks stored audit snapshots as mismatched when their digest no longer matches",async()=>{
 const original=snapshot("listing-1"),tampered={...original,contacts:99};
 const db={query:async(sql:string)=>sql.includes("FROM description_experiment_evaluations")?{rows:[{id:"audit-2",evaluated_at:"2026-10-09T12:00:00.000Z",input_sha256:digest([original]),snapshot_count:1,result:evaluation}]}:sql.includes("FROM description_experiment_metric_snapshots")?{rows:[{snapshot:tampered}]}:{rows:[]}};
 const store=new PostgresDescriptionExperimentStore(db as any);
 const history=await store.evaluationHistory("experiment-1");
 assert.equal(history[0]!.integrity,"MISMATCH");
});
