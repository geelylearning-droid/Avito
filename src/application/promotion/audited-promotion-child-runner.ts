import type { ActionPlan, ExecutionRecord, ISODateTime } from "../../domain/model.js";
import type { ExecutionStore } from "../../infrastructure/db/execution-contracts.js";
import type { ExecutionContext, ExecutionPolicy, MutationExecutor } from "../execution/types.js";
import { executeWithAudit } from "../execution/audited-executor.js";
import { buildPromotionChildActionPlan } from "./cpx-child-action-plan.js";
import type { PromotionExecutionBatch } from "./portfolio-execution-batch.js";
import type { PromotionChildRunner } from "./promotion-batch-runner.js";

export function createAuditedPromotionChildRunner(input:{
 executor:MutationExecutor;
 store:ExecutionStore;
 policy:ExecutionPolicy;
 contextFor:(plan:ActionPlan,now:ISODateTime)=>Omit<ExecutionContext,"plan"|"now">;
 now:()=>ISODateTime;
}):PromotionChildRunner{
 return {
  async run(plan:ActionPlan):Promise<ExecutionRecord>{
   const now=input.now();
   return executeWithAudit({
    executor:input.executor,
    store:input.store,
    policy:input.policy,
    context:{plan,now,...input.contextFor(plan,now)},
   });
  },
 };
}

export async function loadPromotionBatchProgress(input:{
 batchChildPlanIds:Readonly<Record<string,string>>;
 store:ExecutionStore;
}):Promise<{childStates:Record<string,"PENDING"|"SUCCEEDED"|"FAILED"|"UNCERTAIN">}>{
 const childStates:Record<string,"PENDING"|"SUCCEEDED"|"FAILED"|"UNCERTAIN">={};
 for(const [childId,actionPlanId] of Object.entries(input.batchChildPlanIds)){
  const record=await input.store.findExecutionRecord(actionPlanId);
  if(!record){childStates[childId]="PENDING";continue;}
  if(record.result==="SUCCEEDED") childStates[childId]="SUCCEEDED";
  else if(record.result==="FAILED"||record.result==="CANCELLED") childStates[childId]="FAILED";
  else childStates[childId]="UNCERTAIN";
 }
 return {childStates};
}

export async function loadPromotionBatchProgressForBatch(input:{
 parent:ActionPlan;
 batch:PromotionExecutionBatch;
 store:ExecutionStore;
 createdAt:ISODateTime;
 expiresAt:ISODateTime;
}):Promise<{childStates:Record<string,"PENDING"|"SUCCEEDED"|"FAILED"|"UNCERTAIN">}>{
 const batchChildPlanIds:Record<string,string>={};
 for(const child of input.batch.children){
  const plan=buildPromotionChildActionPlan({
   parent:input.parent,
   batch:input.batch,
   child,
   createdAt:input.createdAt,
   expiresAt:input.expiresAt,
  });
  batchChildPlanIds[child.id]=plan.id;
 }
 return loadPromotionBatchProgress({batchChildPlanIds,store:input.store});
}
