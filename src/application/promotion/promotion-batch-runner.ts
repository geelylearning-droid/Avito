import type { ActionPlan, ExecutionRecord, ISODateTime } from "../../domain/model.js";
import type { PromotionExecutionBatch } from "./portfolio-execution-batch.js";
import { buildPromotionChildActionPlan } from "./cpx-child-action-plan.js";
import { evaluatePromotionBatchGate, type PromotionBatchProgress, type PromotionChildExecutionState } from "./portfolio-reconciliation-gate.js";

export interface PromotionChildRunner { run(plan:ActionPlan):Promise<ExecutionRecord>; }
export interface PromotionBatchRunResult {
 status:"BLOCKED"|"FAILED"|"UNCERTAIN"|"SUCCEEDED";
 progress:PromotionBatchProgress; executedChildIds:string[]; reason:string;
}
function mapState(record:ExecutionRecord):PromotionChildExecutionState {
 if(record.result==="SUCCEEDED") return "SUCCEEDED";
 if(record.result==="FAILED"||record.result==="CANCELLED") return "FAILED";
 return "UNCERTAIN";
}
function isValidChildExecutionRecord(record:ExecutionRecord,plan:ActionPlan):boolean {
 if(!record||record.actionPlanId!==plan.id||typeof record.id!=="string"||!record.id.trim()) return false;
 if(!["IN_PROGRESS","UNCERTAIN","SUCCEEDED","FAILED","CANCELLED"].includes(record.result)) return false;
 const startedMs=Date.parse(record.startedAt);
 if(!Number.isFinite(startedMs)) return false;
 if(record.completedAt!==undefined){
  const completedMs=Date.parse(record.completedAt);
  if(!Number.isFinite(completedMs)||completedMs<startedMs) return false;
 }
 if((record.result==="SUCCEEDED"||record.result==="FAILED"||record.result==="CANCELLED")&&record.completedAt===undefined) return false;
 if((record.result==="IN_PROGRESS"||record.result==="UNCERTAIN")&&record.completedAt!==undefined) return false;
 return true;
}
export async function runPromotionExecutionBatch(input:{
 parent:ActionPlan; batch:PromotionExecutionBatch; runner:PromotionChildRunner;
 now:ISODateTime; expiresAt:ISODateTime; initialProgress?:PromotionBatchProgress;
}):Promise<PromotionBatchRunResult>{
 const childStates:{[id:string]:PromotionChildExecutionState}={...(input.initialProgress?.childStates??{})};
 const executedChildIds:string[]=[];
 const nowMs=Date.parse(input.now),parentExpiryMs=Date.parse(input.parent.expiresAt),childExpiryMs=Date.parse(input.expiresAt);
 if(!Number.isFinite(nowMs)||!Number.isFinite(parentExpiryMs)||!Number.isFinite(childExpiryMs)||
    childExpiryMs<=nowMs||childExpiryMs>parentExpiryMs) {
  return {status:"BLOCKED",progress:{childStates},executedChildIds,reason:"invalid_or_expired_promotion_action_window"};
 }
 if(nowMs>=parentExpiryMs) {
  return {status:"BLOCKED",progress:{childStates},executedChildIds,reason:"parent_promotion_action_plan_expired"};
 }
 for(;;){
  const gate=evaluatePromotionBatchGate(input.batch,{childStates});
  if(gate.status==="BLOCKED"||gate.status==="FAILED"||gate.status==="UNCERTAIN"||gate.status==="SUCCEEDED")
   return {status:gate.status,progress:{childStates},executedChildIds,reason:gate.reason};
  for(const id of gate.nextChildIds){
   const child=input.batch.children.find(c=>c.id===id);
   if(!child) return {status:"BLOCKED",progress:{childStates},executedChildIds,reason:"released_child_missing_from_batch"};
   let plan:ActionPlan;
   try {
    plan=buildPromotionChildActionPlan({parent:input.parent,batch:input.batch,child,createdAt:input.now,expiresAt:input.expiresAt});
   } catch(error) {
    return {status:"BLOCKED",progress:{childStates},executedChildIds,reason:error instanceof Error?error.message:"child_action_plan_invalid"};
   }
   const record=await input.runner.run(plan);
   executedChildIds.push(id);
   if(!isValidChildExecutionRecord(record,plan)){
    childStates[id]="UNCERTAIN";
    return {status:"UNCERTAIN",progress:{childStates},executedChildIds,reason:"child_execution_record_untrusted_requires_reconciliation"};
   }
   childStates[id]=mapState(record);
   if(childStates[id]!=="SUCCEEDED"){
    const stopped=evaluatePromotionBatchGate(input.batch,{childStates});
    return {status:stopped.status==="FAILED"?"FAILED":stopped.status==="UNCERTAIN"?"UNCERTAIN":"BLOCKED",progress:{childStates},executedChildIds,reason:stopped.reason};
   }
  }
 }
}
