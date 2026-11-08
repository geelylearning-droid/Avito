import type { ActionPlan, ExecutionRecord, ISODateTime } from "../../domain/model.js";
import type { ExecutionStore } from "../../infrastructure/db/execution-contracts.js";
import type { RemoteExecutionResolver } from "../execution/reconcile-uncertain.js";
import { reconcileUncertainExecution } from "../execution/reconcile-uncertain.js";
import type { PromotionExecutionBatch } from "./portfolio-execution-batch.js";
import type { PromotionBatchProgress, PromotionChildExecutionState } from "./portfolio-reconciliation-gate.js";
import { buildPromotionChildActionPlan, promotionChildActionPlanId } from "./cpx-child-action-plan.js";
import { runPromotionExecutionBatch, type PromotionBatchRunResult } from "./promotion-batch-runner.js";

function stateOf(record:ExecutionRecord):PromotionChildExecutionState {
 if(record.result==="SUCCEEDED") return "SUCCEEDED";
 if(record.result==="FAILED"||record.result==="CANCELLED") return "FAILED";
 return "UNCERTAIN";
}

export async function loadPromotionBatchProgress(input:{
 store:ExecutionStore; parent:ActionPlan; batch:PromotionExecutionBatch; now:ISODateTime; expiresAt:ISODateTime;
}):Promise<PromotionBatchProgress>{
 const childStates:Record<string,PromotionChildExecutionState>={};
 for(const child of input.batch.children){
  if(!input.store.findActionPlan) throw new Error("Persisted child plan lookup is required for batch recovery");
  const planId=promotionChildActionPlanId(input.parent.id,child.id);
  const persisted=await input.store.findActionPlan(planId);
  if(persisted){
   const expected=buildPromotionChildActionPlan({parent:input.parent,batch:input.batch,child,createdAt:persisted.createdAt,expiresAt:persisted.expiresAt});
   if(persisted.id!==expected.id||persisted.actionType!==expected.actionType||persisted.payloadHash!==expected.payloadHash||
      JSON.stringify(persisted.target)!==JSON.stringify(expected.target)||JSON.stringify(persisted.payload)!==JSON.stringify(expected.payload)||
      persisted.maxCommitmentKopecks!==expected.maxCommitmentKopecks||persisted.idempotencyKey!==expected.idempotencyKey||
      persisted.createdAt!==expected.createdAt||persisted.expiresAt!==expected.expiresAt) {
    throw new Error("Persisted promotion child plan does not match batch definition");
   }
   const record=await input.store.findExecutionRecord(persisted.id);
   if(record){
    if(record.actionPlanId!==persisted.id) throw new Error("Persisted promotion execution identity mismatch");
    childStates[child.id]=stateOf(record);
   }
  }
 }
 return {childStates};
}

export async function reconcilePromotionBatchProgress(input:{
 store:ExecutionStore; parent:ActionPlan; batch:PromotionExecutionBatch; resolver:RemoteExecutionResolver;
 now:ISODateTime; expiresAt:ISODateTime;
}):Promise<PromotionBatchProgress>{
 const loaded=await loadPromotionBatchProgress(input);
 const childStates:Record<string,PromotionChildExecutionState>={...loaded.childStates};
 const progress:PromotionBatchProgress={childStates};
 for(const child of input.batch.children){
  if(progress.childStates[child.id]!=="UNCERTAIN") continue;
  if(!input.store.findActionPlan) throw new Error("Persisted child plan lookup is required for batch recovery");
  const planId=promotionChildActionPlanId(input.parent.id,child.id);
  const plan=await input.store.findActionPlan(planId);
  if(!plan) continue;
  const expected=buildPromotionChildActionPlan({parent:input.parent,batch:input.batch,child,createdAt:plan.createdAt,expiresAt:plan.expiresAt});
  if(plan.id!==expected.id||plan.actionType!==expected.actionType||plan.payloadHash!==expected.payloadHash||
     JSON.stringify(plan.target)!==JSON.stringify(expected.target)||JSON.stringify(plan.payload)!==JSON.stringify(expected.payload)||
     plan.maxCommitmentKopecks!==expected.maxCommitmentKopecks||plan.idempotencyKey!==expected.idempotencyKey) {
   throw new Error("Persisted promotion child plan does not match batch definition");
  }
  const record=await input.store.findExecutionRecord(plan.id);
  if(record&&record.actionPlanId!==plan.id) throw new Error("Persisted promotion execution identity mismatch");
  if(!record || (record.result!=="UNCERTAIN" && record.result!=="IN_PROGRESS")) continue;
  const commitment=plan.maxCommitmentKopecks;
  if(commitment===undefined || !Number.isSafeInteger(commitment) || commitment<0) throw new Error("Promotion child has invalid commitment");
  let amount=0;
  if(commitment>0){
   if(!input.store.activeReservationKopecks) throw new Error("Promotion reconciliation requires reservation lookup");
   amount=await input.store.activeReservationKopecks(plan.id);
   if(amount!==commitment) throw new Error("Promotion reconciliation reservation mismatch");
  }
  const result=await reconcileUncertainExecution({store:input.store,resolver:input.resolver,record,amountKopecks:amount,now:input.now});
  childStates[child.id]=result.state==="SUCCEEDED"?"SUCCEEDED":result.state==="FAILED"?"FAILED":"UNCERTAIN";
 }
 return progress;
}

export async function resumePersistedPromotionBatch(input:{
 store:ExecutionStore; parent:ActionPlan; batch:PromotionExecutionBatch; resolver:RemoteExecutionResolver;
 runChild:(plan:ActionPlan)=>Promise<ExecutionRecord>; now:ISODateTime; expiresAt:ISODateTime;
}):Promise<PromotionBatchRunResult>{
 const progress=await reconcilePromotionBatchProgress({store:input.store,parent:input.parent,batch:input.batch,resolver:input.resolver,now:input.now,expiresAt:input.expiresAt});
 return runPersistedPromotionBatch({store:input.store,parent:input.parent,batch:input.batch,runChild:input.runChild,now:input.now,expiresAt:input.expiresAt,progress});
}

export async function runPersistedPromotionBatch(input:{
 store:ExecutionStore; parent:ActionPlan; batch:PromotionExecutionBatch;
 runChild:(plan:ActionPlan)=>Promise<ExecutionRecord>; now:ISODateTime; expiresAt:ISODateTime;
 progress?:PromotionBatchProgress;
}):Promise<PromotionBatchRunResult>{
 const progress=input.progress??{childStates:{}};
 return runPromotionExecutionBatch({
  parent:input.parent,batch:input.batch,initialProgress:progress,now:input.now,expiresAt:input.expiresAt,
  runner:{run:async(plan)=>{
   await input.store.saveActionPlan(plan);
   const existing=await input.store.findExecutionRecord(plan.id);
   if(existing) return existing;
   const record=await input.runChild(plan);
   await input.store.saveExecutionRecord(record);
   return record;
  }}
 });
}
