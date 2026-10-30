import type { ActionPlan, ExecutionRecord, ISODateTime } from "../../domain/model.js";
import type { MutationExecutor } from "../execution/types.js";
import type { PromotionExecutionBatch } from "./portfolio-execution-batch.js";
import { buildPromotionChildActionPlan } from "./cpx-child-action-plan.js";
import { evaluatePromotionBatchGate, type PromotionChildExecutionState } from "./portfolio-reconciliation-gate.js";

export interface PromotionBatchExecutionStore {
  findChildExecution(childMutationId:string):Promise<ExecutionRecord|null>;
  saveChildExecution(childMutationId:string,record:ExecutionRecord):Promise<void>;
}
export async function runPromotionBatchStep(input:{
 parent:ActionPlan; batch:PromotionExecutionBatch; executor:MutationExecutor; store:PromotionBatchExecutionStore;
 now:ISODateTime; expiresAt:ISODateTime; requiresApproval?:boolean;
}){
 const childStates:Record<string,PromotionChildExecutionState>={};
 const records=new Map<string,ExecutionRecord|null>();
 for(const child of input.batch.children){
   const record=await input.store.findChildExecution(child.id);
   records.set(child.id,record);
   childStates[child.id]=!record?"PENDING":record.result==="SUCCEEDED"?"SUCCEEDED":record.result==="FAILED"||record.result==="CANCELLED"?"FAILED":"UNCERTAIN";
 }
 let gate=evaluatePromotionBatchGate(input.batch,{childStates});
 if(!["CUTS_PENDING","ADDS_PENDING","UNCERTAIN"].includes(gate.status)) return {...gate,executedChildIds:[] as string[]};
 const executedChildIds:string[]=[];
 for(const childId of gate.nextChildIds){
   const child=input.batch.children.find(c=>c.id===childId);
   if(!child) return {status:"BLOCKED" as const,executedChildIds,reason:"gate_returned_unknown_child"};
   const existing=records.get(childId)??null;
   const plan=buildPromotionChildActionPlan({parent:input.parent,batch:input.batch,child,createdAt:input.now,expiresAt:input.expiresAt,requiresApproval:input.requiresApproval});
   let record:ExecutionRecord;
   if(existing){
     record=await input.executor.reconcile(plan,existing);
   }else{
     record=await input.executor.execute(plan);
     if(record.result==="UNCERTAIN"||record.result==="IN_PROGRESS") record=await input.executor.reconcile(plan,record);
   }
   await input.store.saveChildExecution(childId,record);
   executedChildIds.push(childId);
   childStates[childId]=record.result==="SUCCEEDED"?"SUCCEEDED":record.result==="FAILED"||record.result==="CANCELLED"?"FAILED":"UNCERTAIN";
   if(childStates[childId]!=="SUCCEEDED") break;
 }
 gate=evaluatePromotionBatchGate(input.batch,{childStates});
 return {...gate,executedChildIds};
}
