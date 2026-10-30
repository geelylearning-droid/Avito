import { createHash } from "node:crypto";
import type { ActionPlan, UUID } from "../../domain/model.js";
import { buildCpxAutoMutation, type CpxBudgetType } from "../../integrations/avito/cpx-contract.js";

export interface PromotionDoseExplicitTarget {
  listingId:UUID;
  itemID:number;
  actionTypeID:number;
  budgetPenny:number;
  budgetType:CpxBudgetType;
}
export interface PromotionDoseChildMutation {
  id:string;
  listingId:UUID;
  itemId:number;
  arm:"CONTROL"|"LOW"|"MEDIUM"|"HIGH";
  targetSpendKopecks:number;
  payload:Readonly<Record<string,unknown>>;
}
export interface PromotionDoseExecutionBatch {
  parentActionPlanId:UUID;
  children:PromotionDoseChildMutation[];
  assignmentCount:number;
  reconciliationRule:"ALL_ASSIGNMENTS_EXACT_STATE";
  executable:false;
  blockers:string[];
}
function stableJson(value:unknown):string{
  if(Array.isArray(value))return "["+value.map(stableJson).join(",")+"]";
  if(value&&typeof value==="object")return "{"+Object.entries(value as Record<string,unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+":"+stableJson(v)).join(",")+"}";
  return JSON.stringify(value);
}
const hash=(value:unknown)=>createHash("sha256").update(stableJson(value)).digest("hex");
const nonnegativeInt=(value:unknown):value is number=>Number.isSafeInteger(value)&&(value as number)>=0;

export function decomposePromotionDoseActivation(input:{plan:ActionPlan;targets:readonly PromotionDoseExplicitTarget[]}):PromotionDoseExecutionBatch{
  const blockers:string[]=[];
  if(input.plan.actionType!=="AVITO_ACTIVATE_PROMOTION_DOSE_EXPERIMENT") blockers.push("unsupported_parent_action");
  if(input.plan.preconditions.platformMutationContract!=="VERIFIED") blockers.push("platform_mutation_contract_unverified");
  if(input.plan.preconditions.requiresAllAssignmentsReconciled!==true) blockers.push("exact_assignment_reconciliation_not_required");
  const raw=Array.isArray(input.plan.payload.assignments)?input.plan.payload.assignments as Array<Record<string,unknown>>:[];
  const assignments=new Map<string,{arm:PromotionDoseChildMutation["arm"];targetSpendKopecks:number}>();
  for(const assignment of raw){
    const listingId=assignment.listingId,arm=assignment.arm,target=assignment.targetSpendKopecks;
    if(typeof listingId!=="string"||!["CONTROL","LOW","MEDIUM","HIGH"].includes(String(arm))||!nonnegativeInt(target)){blockers.push("invalid_assignment");continue;}
    if(assignments.has(listingId)){blockers.push("duplicate_assignment:"+listingId);continue;}
    assignments.set(listingId,{arm:arm as PromotionDoseChildMutation["arm"],targetSpendKopecks:target});
  }
  const targetIds=new Set<string>(); const children:PromotionDoseChildMutation[]=[];
  for(const target of input.targets){
    if(targetIds.has(target.listingId)){blockers.push("duplicate_explicit_target:"+target.listingId);continue;}
    targetIds.add(target.listingId);
    const assignment=assignments.get(target.listingId);
    if(!assignment){blockers.push("unexpected_explicit_target:"+target.listingId);continue;}
    if(target.budgetPenny!==assignment.targetSpendKopecks){blockers.push("dose_target_mismatch:"+target.listingId);continue;}
    try{
      const payload=buildCpxAutoMutation(target) as unknown as Readonly<Record<string,unknown>>;
      children.push({id:hash([input.plan.id,target.listingId,assignment.arm,payload]),listingId:target.listingId,itemId:target.itemID,arm:assignment.arm,targetSpendKopecks:assignment.targetSpendKopecks,payload});
    }catch{blockers.push("invalid_explicit_cpx_target:"+target.listingId);}
  }
  for(const listingId of assignments.keys()) if(!targetIds.has(listingId)) blockers.push("explicit_cpx_target_required:"+listingId);
  return{parentActionPlanId:input.plan.id,children,assignmentCount:assignments.size,reconciliationRule:"ALL_ASSIGNMENTS_EXACT_STATE",executable:false,blockers};
}
