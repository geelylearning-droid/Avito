import { createHash, randomUUID } from "node:crypto";
import type { ActionPlan, ISODateTime } from "../../domain/model.js";
import type { PromotionChildMutation, PromotionExecutionBatch } from "./portfolio-execution-batch.js";

function stableJson(value:unknown):string{
 if(Array.isArray(value))return "["+value.map(stableJson).join(",")+"]";
 if(value&&typeof value==="object")return "{"+Object.entries(value as Record<string,unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+":"+stableJson(v)).join(",")+"}";
 return JSON.stringify(value);
}
const hash=(value:unknown)=>createHash("sha256").update(stableJson(value)).digest("hex");

export function buildPromotionChildActionPlan(input:{
 parent:ActionPlan;
 batch:PromotionExecutionBatch;
 child:PromotionChildMutation;
 createdAt:ISODateTime;
 expiresAt:ISODateTime;
 requiresApproval?:boolean;
}):ActionPlan{
 if(input.parent.id!==input.batch.parentActionPlanId) throw new Error("Promotion batch parent identity mismatch");
 if(input.batch.blockers.length) throw new Error("Promotion batch has unresolved blockers");
 if(!input.batch.children.some((child)=>child.id===input.child.id)) throw new Error("Promotion child is not part of the batch");
 if(input.parent.preconditions.platformMutationContract!=="VERIFIED") throw new Error("CPX mutation contract is not verified");
 const opName=input.child.operation==="SET_MANUAL"?"setManual":input.child.operation==="SET_AUTO"?"setAuto":"removePromotion";
 const payload={
   avitoOperation:opName,
   ...input.child.payload,
   parentActionPlanId:input.parent.id,
   childMutationId:input.child.id,
   phase:input.child.phase,
 };
 const payloadHash=hash(payload);
 return{
   id:hash([input.parent.id,input.child.id]),
   decisionId:input.parent.decisionId,
   actionType:input.child.operation==="SET_MANUAL"?"CPX_SET_MANUAL":input.child.operation==="SET_AUTO"?"CPX_SET_AUTO":"CPX_REMOVE",
   target:{scope:"promotion-listing",listingId:input.child.listingId,itemId:String(input.child.itemId)},
   payload,
   payloadHash,
   preconditions:{
     platformMutationContract:"VERIFIED",
     parentActionPlanId:input.parent.id,
     batchExecutionOrder:"CUT_BEFORE_ADD",
     phase:input.child.phase,
     requiresExactReconciliation:true,
     additionsRequireAllCutsReconciled:true,
   },
   maxCommitmentKopecks:Math.max(0,input.child.financialDeltaKopecks),
   idempotencyKey:hash([input.child.operation,input.parent.id,input.child.id,payload]),
   requiresApproval:input.requiresApproval??true,
   expiresAt:input.expiresAt,
   createdAt:input.createdAt,
 };
}
