import { createHash, randomUUID } from "node:crypto";
import type { ActionPlan, ISODateTime } from "../../domain/model.js";
import type { PromotionDoseExperiment } from "./promotion-dose-response.js";

function stableJson(value:unknown):string{
 if(Array.isArray(value))return "["+value.map(stableJson).join(",")+"]";
 if(value&&typeof value==="object")return "{"+Object.entries(value as Record<string,unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+":"+stableJson(v)).join(",")+"}";
 return JSON.stringify(value);
}
const hash=(value:unknown)=>createHash("sha256").update(stableJson(value)).digest("hex");

export function buildPromotionDoseActivationPlan(input:{
 experiment:PromotionDoseExperiment;
 createdAt:ISODateTime;
 expiresAt:ISODateTime;
 requiresApproval?:boolean;
}):ActionPlan{
 const e=input.experiment;
 if(e.status!=="PLANNED")throw new Error("Only a PLANNED promotion dose experiment can be activated");
 if(!e.assignments.length)throw new Error("Promotion dose experiment has no assignments");
 const assignments=e.assignments.map(a=>({listingId:a.listingId,arm:a.arm,targetSpendKopecks:a.targetSpendKopecks}));
 if(assignments.some(a=>!Number.isSafeInteger(a.targetSpendKopecks)||a.targetSpendKopecks<0))throw new Error("Invalid promotion dose target spend");
 const payload={
   experimentId:e.id,
   scopeKey:e.scopeKey,
   assignments,
   activationRule:"ALL_ASSIGNMENTS_MUST_RECONCILE",
   mutationContract:"UNVERIFIED",
 };
 const maxCommitmentKopecks=assignments.reduce((sum,a)=>sum+a.targetSpendKopecks,0);
 return{
   id:randomUUID(),
   decisionId:e.decisionId,
   actionType:"AVITO_ACTIVATE_PROMOTION_DOSE_EXPERIMENT",
   target:{scope:"promotion-dose-experiment",experimentId:e.id},
   payload,
   payloadHash:hash(payload),
   preconditions:{
     experimentStatus:"PLANNED",
     assignmentCount:assignments.length,
     requiresAllAssignmentsPreflightReady:true,
     requiresAllAssignmentsReconciled:true,
     platformMutationContract:"UNVERIFIED",
     executionMustFailClosedUntilContractVerified:true,
     transitionToRunningOnlyAfterConfirmedReconciliation:true,
   },
   maxCommitmentKopecks,
   idempotencyKey:hash(["AVITO_ACTIVATE_PROMOTION_DOSE_EXPERIMENT",e.id,assignments]),
   requiresApproval:input.requiresApproval??true,
   expiresAt:input.expiresAt,
   createdAt:input.createdAt,
 };
}
