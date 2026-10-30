import type { ExecutionRecord } from "../../domain/model.js";
import type { RemoteExecutionResolver } from "../execution/reconcile-uncertain.js";
import type { PromotionExecutionBatch } from "./portfolio-execution-batch.js";
import type { PromotionBatchProgress, PromotionChildExecutionState } from "./portfolio-reconciliation-gate.js";

export interface PromotionChildExecutionBinding {
  childId:string;
  actionPlanId:string;
  executionRecord?:ExecutionRecord;
}

export async function reconcilePromotionBatchProgress(input:{
  batch:PromotionExecutionBatch;
  bindings:readonly PromotionChildExecutionBinding[];
  resolver:RemoteExecutionResolver;
}):Promise<PromotionBatchProgress>{
  const expected=new Set(input.batch.children.map((child)=>child.id));
  const seen=new Set<string>();
  const childStates:Record<string,PromotionChildExecutionState>={};

  for(const binding of input.bindings){
    if(!expected.has(binding.childId)) throw new Error("Unknown promotion batch child binding");
    if(seen.has(binding.childId)) throw new Error("Duplicate promotion batch child binding");
    if(!binding.actionPlanId.trim()) throw new Error("Invalid child action plan identity");
    seen.add(binding.childId);

    const record=binding.executionRecord;
    if(!record){childStates[binding.childId]="PENDING";continue;}
    if(record.actionPlanId!==binding.actionPlanId) throw new Error("Child execution record action plan mismatch");
    if(record.result==="FAILED"||record.result==="CANCELLED"){
      childStates[binding.childId]="FAILED";
      continue;
    }

    const remote=await input.resolver.resolve({actionPlanId:binding.actionPlanId,executionRecord:record});
    childStates[binding.childId]=remote==="SUCCEEDED"?"SUCCEEDED":remote==="FAILED"?"FAILED":"UNCERTAIN";
  }

  for(const child of input.batch.children){
    if(!seen.has(child.id)) childStates[child.id]="PENDING";
  }
  return {childStates};
}
