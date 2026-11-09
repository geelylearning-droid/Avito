import { createHash, randomUUID } from "node:crypto";
import type { DescriptionExperimentPlan } from "../../application/experiments/description-experiment.js";
import type { DescriptionExperimentEvaluation, DescriptionExperimentMetricSnapshot } from "../../application/experiments/description-experiment-evaluation.js";

interface QueryResult { rows:Array<Record<string,unknown>>; rowCount?:number|null }
interface DbClient { query(sql:string,params?:unknown[]):Promise<QueryResult>; release():void }
interface DbPool { query(sql:string,params?:unknown[]):Promise<QueryResult>; connect():Promise<DbClient> }
export type DescriptionConfounder="PRICE"|"PHOTOS"|"PROMOTION"|"AVAILABILITY"|"OTHER";
export interface StoredDescriptionExperiment {
 id:string;seed:string;status:"PLANNED"|"RUNNING"|"CONTAMINATED"|"CLOSED"|"CANCELLED";
 plan:DescriptionExperimentPlan;plannedAt:string;startedAt:string|null;closedAt:string|null;
}
const jsonValue=<T>(value:unknown):T=>typeof value==="string"?JSON.parse(value) as T:value as T;
function canonicalJson(value:unknown):string{
 if(value===null||typeof value!=="object")return JSON.stringify(value)??"null";
 if(Array.isArray(value))return "["+value.map(canonicalJson).join(",")+"]";
 const object=value as Record<string,unknown>;
 return "{"+Object.keys(object).sort().filter(key=>object[key]!==undefined).map(key=>JSON.stringify(key)+":"+canonicalJson(object[key])).join(",")+"}";
}

function mapRow(row:Record<string,unknown>):StoredDescriptionExperiment {
 return {id:String(row.id),seed:String(row.seed),status:String(row.status) as StoredDescriptionExperiment["status"],
  plan:jsonValue<DescriptionExperimentPlan>(row.plan),plannedAt:new Date(String(row.planned_at)).toISOString(),
  startedAt:row.started_at?new Date(String(row.started_at)).toISOString():null,
  closedAt:row.closed_at?new Date(String(row.closed_at)).toISOString():null};
}
export class PostgresDescriptionExperimentStore {
 constructor(private readonly db:DbPool){}
 async create(plan:DescriptionExperimentPlan):Promise<StoredDescriptionExperiment>{
  if(plan.status!=="READY")throw new Error("Нельзя сохранять план как готовый: требуется минимум 10 сопоставимых пар");
  const client=await this.db.connect();
  try{
   await client.query("BEGIN");
   const inserted=await client.query("INSERT INTO description_experiments(id,seed,status,plan) VALUES($1,$2,'PLANNED',$3::jsonb) RETURNING *",
    [plan.experimentId,plan.seed,JSON.stringify(plan)]);
   for(const a of plan.assignments)await client.query(
    "INSERT INTO description_experiment_assignments(experiment_id,listing_id,pair_id,stratum,arm,content_version_id,description_hash,baseline_snapshot) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)",
    [plan.experimentId,a.listingId,a.pairId,a.stratum,a.arm,a.contentVersionId,a.descriptionHash,JSON.stringify(a.baseline)]);
   await client.query("INSERT INTO description_experiment_events(experiment_id,event_type,payload) VALUES($1,'PLAN_CREATED',$2::jsonb)",
    [plan.experimentId,JSON.stringify({matchedPairs:plan.matchedPairs,assignments:plan.assignments.length,excluded:plan.excludedListingIds.length})]);
   await client.query("COMMIT");
   if(!inserted.rows[0])throw new Error("Не удалось сохранить эксперимент");
   return mapRow(inserted.rows[0]);
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
 }
 async list():Promise<StoredDescriptionExperiment[]>{
  const r=await this.db.query("SELECT * FROM description_experiments ORDER BY planned_at DESC LIMIT 100");
  return r.rows.map(mapRow);
 }
 async get(id:string):Promise<StoredDescriptionExperiment|undefined>{
  const r=await this.db.query("SELECT * FROM description_experiments WHERE id=$1",[id]);
  return r.rows[0]?mapRow(r.rows[0]):undefined;
 }
 async start(id:string,confirmedAt=new Date().toISOString()):Promise<StoredDescriptionExperiment|undefined>{
  if(!Number.isFinite(Date.parse(confirmedAt)))throw new Error("Некорректное время подтверждения запуска");
  const client=await this.db.connect();
  try{
   await client.query("BEGIN");
   const found=await client.query("SELECT * FROM description_experiments WHERE id=$1 FOR UPDATE",[id]);
   const row=found.rows[0];if(!row){await client.query("ROLLBACK");return undefined;}
   if(row.status!=="PLANNED")throw new Error("Запустить можно только эксперимент в статусе PLANNED");
   const plan=jsonValue<DescriptionExperimentPlan>(row.plan);
   if(plan.status!=="READY"||plan.matchedPairs<10)throw new Error("Недостаточно сопоставимых пар");
   const active=await client.query(
    "SELECT e.listing_id,e.content_version_id AS expected_version,a.id AS active_assignment_id,a.content_version_id AS active_version,a.starts_at " +
    "FROM description_experiment_assignments e LEFT JOIN listing_content_assignments a ON a.listing_id=e.listing_id AND a.ends_at IS NULL " +
    "WHERE e.experiment_id=$1 ORDER BY e.listing_id",[id]);
   if(active.rows.length!==plan.assignments.length||active.rows.some(x=>!x.active_version||String(x.active_version)!==String(x.expected_version)||!x.starts_at))
    throw new Error("Не все объявления имеют активную версию из плана. Сначала вручную зафиксируйте версии в Content Studio.");
   for(const a of active.rows)await client.query(
    "UPDATE description_experiment_assignments SET activated_assignment_id=$3,activated_at=$4 WHERE experiment_id=$1 AND listing_id=$2",
    [id,a.listing_id,a.active_assignment_id,a.starts_at]);
   const effectiveStart=new Date(Math.max(Date.parse(String(row.planned_at)),...active.rows.map(x=>Date.parse(String(x.starts_at)))));
   if(!Number.isFinite(effectiveStart.getTime()))throw new Error("Не удалось определить начало фактического периода");
   const updated=await client.query("UPDATE description_experiments SET status='RUNNING',started_at=$2,updated_at=now() WHERE id=$1 RETURNING *",
    [id,effectiveStart.toISOString()]);
   await client.query("INSERT INTO description_experiment_events(experiment_id,event_type,payload) VALUES($1,'STARTED',$2::jsonb)",
    [id,JSON.stringify({startedAt:effectiveStart.toISOString(),operatorConfirmedAt:confirmedAt,operatorConfirmationRequired:true})]);
   await client.query("COMMIT");
   return updated.rows[0]?mapRow(updated.rows[0]):undefined;
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
 }
 async recordConfounderChange(id:string,listingId:string,type:DescriptionConfounder,details:string,occurredAt=new Date().toISOString()):Promise<void>{
  if(!["PRICE","PHOTOS","PROMOTION","AVAILABILITY","OTHER"].includes(type))throw new Error("Неизвестный тип изменения условий");
  if(!details.trim()||details.length>1000||!Number.isFinite(Date.parse(occurredAt)))throw new Error("Укажите описание изменения и корректное время");
  const client=await this.db.connect();
  try{
   await client.query("BEGIN");
   const found=await client.query("SELECT status,started_at FROM description_experiments WHERE id=$1 FOR UPDATE",[id]);
   const row=found.rows[0];if(!row)throw new Error("Эксперимент не найден");
   if(row.status!=="RUNNING"&&row.status!=="CONTAMINATED")throw new Error("Фиксировать изменения можно только во время эксперимента");
   if(Date.parse(occurredAt)<Date.parse(String(row.started_at)))throw new Error("Изменение не может предшествовать фактическому началу эксперимента");
   const member=await client.query("SELECT 1 FROM description_experiment_assignments WHERE experiment_id=$1 AND listing_id=$2",[id,listingId]);
   if(!member.rows.length)throw new Error("Объявление не входит в этот эксперимент");
   await client.query("INSERT INTO description_experiment_events(experiment_id,listing_id,event_type,occurred_at,payload) VALUES($1,$2,'CONFOUNDER_CHANGED',$3,$4::jsonb)",
    [id,listingId,occurredAt,JSON.stringify({type,details,invalidatesCleanComparison:true})]);
   await client.query("UPDATE description_experiments SET status='CONTAMINATED',updated_at=now() WHERE id=$1",[id]);
   await client.query("COMMIT");
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
 }
 async close(id:string,closedAt=new Date().toISOString()):Promise<StoredDescriptionExperiment|undefined>{
  if(!Number.isFinite(Date.parse(closedAt)))throw new Error("Некорректное время завершения");
  const client=await this.db.connect();
  try{
   await client.query("BEGIN");
   const found=await client.query("SELECT * FROM description_experiments WHERE id=$1 FOR UPDATE",[id]);
   const row=found.rows[0];if(!row){await client.query("ROLLBACK");return undefined;}
   if(row.status!=="RUNNING"&&row.status!=="CONTAMINATED")throw new Error("Закрыть можно только запущенный эксперимент");
   if(Date.parse(closedAt)<Date.parse(String(row.started_at)))throw new Error("Завершение не может предшествовать началу");
   const updated=await client.query("UPDATE description_experiments SET status='CLOSED',closed_at=$2,updated_at=now() WHERE id=$1 RETURNING *",[id,closedAt]);
   await client.query("INSERT INTO description_experiment_events(experiment_id,event_type,occurred_at,payload) VALUES($1,'CLOSED',$2,$3::jsonb)",
    [id,closedAt,JSON.stringify({closedAt,previousStatus:row.status})]);
   await client.query("COMMIT");
   return updated.rows[0]?mapRow(updated.rows[0]):undefined;
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
 }
 async activations(id:string):Promise<Array<{listingId:string;arm:"CONTROL"|"VARIANT";contentVersionId:string;assignedAt:string|null;endsAt:string|null;baseline:unknown;currentVersionMatches:boolean}>>{
  const r=await this.db.query(
   "SELECT e.listing_id,e.arm,e.content_version_id,e.baseline_snapshot,e.activated_at,a.ends_at,a.content_version_id AS actual_version " +
   "FROM description_experiment_assignments e LEFT JOIN listing_content_assignments a ON a.id=e.activated_assignment_id " +
   "WHERE e.experiment_id=$1 ORDER BY e.listing_id",[id]);
  return r.rows.map(x=>({listingId:String(x.listing_id),arm:String(x.arm) as "CONTROL"|"VARIANT",contentVersionId:String(x.content_version_id),
   assignedAt:x.activated_at?new Date(String(x.activated_at)).toISOString():null,
   endsAt:x.ends_at?new Date(String(x.ends_at)).toISOString():null,baseline:jsonValue(x.baseline_snapshot),
   currentVersionMatches:!!x.actual_version&&String(x.actual_version)===String(x.content_version_id)}));
 }
 async recordEvaluation(id:string,snapshots:readonly DescriptionExperimentMetricSnapshot[],evaluation:DescriptionExperimentEvaluation):Promise<{id:string;evaluatedAt:string;inputSha256:string;snapshotCount:number;status:DescriptionExperimentEvaluation["status"]}>{
  const batchId=randomUUID();
  const inputSha256=createHash("sha256").update(canonicalJson(snapshots),"utf8").digest("hex");
  const client=await this.db.connect();
  try{
   await client.query("BEGIN");
   const found=await client.query("SELECT status FROM description_experiments WHERE id=$1 FOR SHARE",[id]);
   if(!found.rows[0])throw new Error("Эксперимент не найден");
   if(found.rows[0].status!=="CLOSED")throw new Error("Сохранять оценку можно только для закрытого эксперимента");
   const inserted=await client.query(
    "INSERT INTO description_experiment_evaluations(id,experiment_id,status,input_sha256,snapshot_count,result) VALUES($1,$2,$3,$4,$5,$6::jsonb) RETURNING evaluated_at",
    [batchId,id,evaluation.status,inputSha256,snapshots.length,JSON.stringify(evaluation)]);
   for(let i=0;i<snapshots.length;i++){
    const snapshot=snapshots[i]!;
    await client.query(
     "INSERT INTO description_experiment_metric_snapshots(id,evaluation_id,ordinal,listing_id,source,snapshot) VALUES($1,$2,$3,$4,$5,$6::jsonb)",
     [randomUUID(),batchId,i,typeof snapshot.listingId==="string"?snapshot.listingId:null,typeof snapshot.source==="string"?snapshot.source:null,JSON.stringify(snapshot)]);
   }
   await client.query("COMMIT");
   return {id:batchId,evaluatedAt:new Date(String(inserted.rows[0]!.evaluated_at)).toISOString(),inputSha256,snapshotCount:snapshots.length,status:evaluation.status};
  }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
 }
 async evaluationHistory(id:string):Promise<Array<{id:string;evaluatedAt:string;inputSha256:string;snapshotCount:number;integrity:"VERIFIED"|"MISMATCH";result:DescriptionExperimentEvaluation;snapshots:unknown[]}>>{
  const evaluations=await this.db.query(
   "SELECT id,evaluated_at,input_sha256,snapshot_count,result FROM description_experiment_evaluations WHERE experiment_id=$1 ORDER BY evaluated_at DESC,id DESC LIMIT 50",[id]);
  const history=[];
  for(const row of evaluations.rows){
   const snapshots=await this.db.query("SELECT snapshot FROM description_experiment_metric_snapshots WHERE evaluation_id=$1 ORDER BY ordinal",[row.id]);
   const payloads=snapshots.rows.map(x=>jsonValue(x.snapshot));
   const actualDigest=createHash("sha256").update(canonicalJson(payloads),"utf8").digest("hex");
   const expectedDigest=String(row.input_sha256);
   const integrity:"VERIFIED"|"MISMATCH"=payloads.length===Number(row.snapshot_count)&&actualDigest===expectedDigest?"VERIFIED":"MISMATCH";
   history.push({id:String(row.id),evaluatedAt:new Date(String(row.evaluated_at)).toISOString(),inputSha256:expectedDigest,
    snapshotCount:Number(row.snapshot_count),integrity,result:jsonValue<DescriptionExperimentEvaluation>(row.result),snapshots:payloads});
  }
  return history;
 }
 async events(id:string):Promise<Array<{eventType:string;listingId:string|null;occurredAt:string;payload:unknown}>>{
  const r=await this.db.query("SELECT event_type,listing_id,occurred_at,payload FROM description_experiment_events WHERE experiment_id=$1 ORDER BY occurred_at,id",[id]);
  return r.rows.map(x=>({eventType:String(x.event_type),listingId:x.listing_id?String(x.listing_id):null,
   occurredAt:new Date(String(x.occurred_at)).toISOString(),payload:jsonValue(x.payload)}));
 }
}
