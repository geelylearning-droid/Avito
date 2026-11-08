import type { TitleExperimentEvaluation, TitleExperimentPlan } from "../../application/competitive-intelligence/title-experiment.js";

interface QueryResult { rows: Array<Record<string, unknown>>; rowCount?: number | null }
interface DbClient {
 query(sql:string,params?:unknown[]):Promise<QueryResult>;
 connect():Promise<{query(sql:string,params?:unknown[]):Promise<QueryResult>;release():void}>;
}
export interface StoredTitleExperiment {
 id:string;seed:string;status:"PLANNED"|"RUNNING"|"EVALUATED"|"CANCELLED";
 plan:TitleExperimentPlan;evaluation:TitleExperimentEvaluation|null;
 plannedAt:string;startedAt:string|null;evaluatedAt:string|null;
}
function jsonValue<T>(value:unknown):T {
 if(typeof value==="string")return JSON.parse(value) as T;
 return value as T;
}
function mapRow(row:Record<string,unknown>):StoredTitleExperiment {
 return {id:String(row.id),seed:String(row.seed),status:String(row.status) as StoredTitleExperiment["status"],
  plan:jsonValue<TitleExperimentPlan>(row.plan),evaluation:row.evaluation==null?null:jsonValue<TitleExperimentEvaluation>(row.evaluation),
  plannedAt:new Date(String(row.planned_at)).toISOString(),
  startedAt:row.started_at?new Date(String(row.started_at)).toISOString():null,
  evaluatedAt:row.evaluated_at?new Date(String(row.evaluated_at)).toISOString():null};
}
export class PostgresTitleExperimentStore {
 constructor(private readonly db:DbClient){}
 async create(plan:TitleExperimentPlan):Promise<StoredTitleExperiment>{
  if(plan.status!=="READY")throw new Error("Нельзя сохранять эксперимент без минимального числа сопоставимых пар");
  const client=await this.db.connect();
  try{
   await client.query("BEGIN");
   const inserted=await client.query(
    "INSERT INTO title_experiments(id,seed,status,plan) VALUES($1,$2,'PLANNED',$3::jsonb) RETURNING *",
    [plan.experimentId,plan.seed,JSON.stringify(plan)]);
   for(const a of plan.assignments){
    await client.query(
     "INSERT INTO title_experiment_assignments(experiment_id,listing_id,pair_id,stratum,arm,content_version_id,title) VALUES($1,$2,$3,$4,$5,$6,$7)",
     [plan.experimentId,a.listingId,a.pairId,a.stratum,a.arm,a.contentVersionId,a.title]);
   }
   await client.query("INSERT INTO title_experiment_events(experiment_id,event_type,payload) VALUES($1,'PLAN_CREATED',$2::jsonb)",
    [plan.experimentId,JSON.stringify({matchedPairs:plan.matchedPairs,assignments:plan.assignments.length,excluded:plan.excludedListingIds.length})]);
   await client.query("COMMIT");
   if(!inserted.rows[0])throw new Error("Не удалось сохранить эксперимент");
   return mapRow(inserted.rows[0]);
  }catch(error){await client.query("ROLLBACK");throw error;}
  finally{client.release();}
 }
 async list():Promise<StoredTitleExperiment[]>{
  const r=await this.db.query("SELECT * FROM title_experiments ORDER BY planned_at DESC LIMIT 100");
  return r.rows.map(mapRow);
 }
 async get(id:string):Promise<StoredTitleExperiment|undefined>{
  const r=await this.db.query("SELECT * FROM title_experiments WHERE id=$1",[id]);
  return r.rows[0]?mapRow(r.rows[0]):undefined;
 }
 async start(id:string,startedAt=new Date().toISOString()):Promise<StoredTitleExperiment|undefined>{
  const at=new Date(startedAt);if(!Number.isFinite(at.getTime()))throw new Error("Некорректная дата начала эксперимента");
  const client=await this.db.connect();
  try{
   await client.query("BEGIN");
   const found=await client.query("SELECT * FROM title_experiments WHERE id=$1 FOR UPDATE",[id]);
   const row=found.rows[0];if(!row){await client.query("ROLLBACK");return undefined;}
   if(row.status!=="PLANNED")throw new Error("Начать можно только эксперимент в статусе PLANNED");
   const plan=jsonValue<TitleExperimentPlan>(row.plan);
   if(plan.status!=="READY")throw new Error("План не прошёл минимальный порог сопоставимых пар");
   const active=await client.query(
    "SELECT e.listing_id,e.content_version_id AS expected_version,a.id AS active_assignment_id,a.content_version_id AS active_version,a.starts_at " +
    "FROM title_experiment_assignments e LEFT JOIN listing_content_assignments a ON a.listing_id=e.listing_id AND a.ends_at IS NULL " +
    "WHERE e.experiment_id=$1 ORDER BY e.listing_id",[id]);
   if(active.rows.length!==plan.assignments.length||active.rows.some(x=>!x.active_version||String(x.active_version)!==String(x.expected_version)||!x.starts_at))
    throw new Error("Не все объявления имеют подтверждённую активную версию из плана. Сначала примените версии вручную и зафиксируйте их через Content Studio.");
   for(const assignment of active.rows){
    await client.query("UPDATE title_experiment_assignments SET activated_assignment_id=$3,activated_at=$4 WHERE experiment_id=$1 AND listing_id=$2",[id,assignment.listing_id,assignment.active_assignment_id,assignment.starts_at]);
   }
   const effectiveStart=new Date(Math.max(Date.parse(String(row.planned_at)),...active.rows.map(x=>new Date(String(x.starts_at)).getTime())));
   if(!Number.isFinite(effectiveStart.getTime()))throw new Error("Не удалось определить время активации версий");
   const updated=await client.query("UPDATE title_experiments SET status='RUNNING',started_at=$2,updated_at=now() WHERE id=$1 RETURNING *",[id,effectiveStart.toISOString()]);
   await client.query("INSERT INTO title_experiment_events(experiment_id,event_type,payload) VALUES($1,'STARTED',$2::jsonb)",
    [id,JSON.stringify({startedAt:effectiveStart.toISOString(),operatorConfirmedAt:at.toISOString(),operatorConfirmationRequired:true})]);
   await client.query("COMMIT");
   return updated.rows[0]?mapRow(updated.rows[0]):undefined;
  }catch(error){await client.query("ROLLBACK");throw error;}
  finally{client.release();}
 }
 async saveEvaluation(id:string,evaluation:TitleExperimentEvaluation):Promise<StoredTitleExperiment|undefined>{
  const client=await this.db.connect();
  try{
   await client.query("BEGIN");
   const found=await client.query("SELECT status FROM title_experiments WHERE id=$1 FOR UPDATE",[id]);
   const row=found.rows[0];if(!row){await client.query("ROLLBACK");return undefined;}
   if(row.status!=="RUNNING")throw new Error("Оценивать можно только запущенный эксперимент");
   const completed=evaluation.status!=="INSUFFICIENT_DATA";
   const updated=await client.query(
    "UPDATE title_experiments SET status=$2,evaluation=$3::jsonb,evaluated_at=CASE WHEN $2='EVALUATED' THEN now() ELSE NULL END,updated_at=now() WHERE id=$1 RETURNING *",
    [id,completed?"EVALUATED":"RUNNING",JSON.stringify(evaluation)]);
   await client.query("INSERT INTO title_experiment_events(experiment_id,event_type,payload) VALUES($1,$2,$3::jsonb)",
    [id,completed?"EVALUATED":"EVALUATION_ATTEMPT",JSON.stringify({status:evaluation.status,ctrPValue:evaluation.ctrPValue})]);
   await client.query("COMMIT");
   return updated.rows[0]?mapRow(updated.rows[0]):undefined;
  }catch(error){await client.query("ROLLBACK");throw error;}
  finally{client.release();}
 }
 async activationAssignments(id:string):Promise<Array<{listingId:string;arm:"CONTROL"|"VARIANT";contentVersionId:string;assignedAt:string|null;endsAt:string|null}>>{
  const r=await this.db.query(
   "SELECT e.listing_id,e.arm,e.content_version_id,e.activated_at,a.ends_at FROM title_experiment_assignments e " +
   "LEFT JOIN listing_content_assignments a ON a.id=e.activated_assignment_id WHERE e.experiment_id=$1 ORDER BY e.listing_id",[id]);
  return r.rows.map(x=>({listingId:String(x.listing_id),arm:String(x.arm) as "CONTROL"|"VARIANT",
   contentVersionId:String(x.content_version_id),assignedAt:x.activated_at?new Date(String(x.activated_at)).toISOString():null,endsAt:x.ends_at?new Date(String(x.ends_at)).toISOString():null}));
 }
 async events(id:string):Promise<Array<{eventType:string;occurredAt:string;payload:unknown}>>{
  const r=await this.db.query("SELECT event_type,occurred_at,payload FROM title_experiment_events WHERE experiment_id=$1 ORDER BY occurred_at,id",[id]);
  return r.rows.map(x=>({eventType:String(x.event_type),occurredAt:new Date(String(x.occurred_at)).toISOString(),payload:x.payload}));
 }
}
