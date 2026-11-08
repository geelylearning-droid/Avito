import { createHash } from "node:crypto";
import type { ActionPlan, UUID } from "../../domain/model.js";
import { buildCpxAutoMutation, buildCpxManualMutation, buildCpxRemoveMutation, type CpxBudgetType } from "../../integrations/avito/cpx-contract.js";

export type ExplicitCpxTarget =
 | { listingId:UUID; phase:"CUT"|"ADD"; itemID:number; mode:"manual"; actionTypeID:number; bidPenny:number; limitPenny?:number }
 | { listingId:UUID; phase:"CUT"|"ADD"; itemID:number; mode:"auto"; actionTypeID:number; budgetPenny:number; budgetType:CpxBudgetType }
 | { listingId:UUID; phase:"CUT"|"ADD"; itemID:number; mode:"removed" };

export interface PromotionChildMutation {
 id:string; listingId:UUID; itemId:number; phase:"CUT"|"ADD";
 operation:"SET_MANUAL"|"SET_AUTO"|"REMOVE";
 payload:Readonly<Record<string,unknown>>;
 financialDeltaKopecks:number;
}
export interface PromotionExecutionBatch {
 parentActionPlanId:UUID; children:PromotionChildMutation[]; cutCount:number; addCount:number;
 maximumAdditionalCommitmentKopecks:number; executionOrder:"CUT_BEFORE_ADD";
 reconciliationRule:"ALL_CHILDREN_EXACT_STATE"; executable:false; blockers:string[];
}
function stableJson(value:unknown):string{
 if(Array.isArray(value))return "["+value.map(stableJson).join(",")+"]";
 if(value&&typeof value==="object")return "{"+Object.entries(value as Record<string,unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+":"+stableJson(v)).join(",")+"}";
 return JSON.stringify(value);
}
const hash=(value:unknown)=>createHash("sha256").update(stableJson(value)).digest("hex");
const nonnegativeInt=(v:unknown):v is number=>Number.isSafeInteger(v)&&(v as number)>=0;
const positiveInt=(v:unknown):v is number=>nonnegativeInt(v)&&(v as number)>0;
function addSafe(total:number,value:number):number|undefined{
 const next=total+value;
 return Number.isSafeInteger(next)?next:undefined;
}

export function decomposePromotionPortfolioPlan(input:{plan:ActionPlan;targets:readonly ExplicitCpxTarget[]}):PromotionExecutionBatch{
 const blockers:string[]=[];
 if(input.plan.actionType!=="AVITO_REALLOCATE_PROMOTION_BUDGET") blockers.push("unsupported_parent_action");
 if(input.plan.preconditions.platformMutationContract!=="VERIFIED") blockers.push("platform_mutation_contract_unverified");
 if(input.plan.preconditions.requiresAtomicReconciliation!==true) blockers.push("atomic_reconciliation_not_required_by_parent");
 const rawCuts=input.plan.payload.cuts;
 const rawAdds=input.plan.payload.allocations;
 if(!Array.isArray(rawCuts)) blockers.push("cuts_payload_missing_or_invalid");
 if(!Array.isArray(rawAdds)) blockers.push("allocations_payload_missing_or_invalid");
 const genericCuts=Array.isArray(rawCuts)?rawCuts as Array<Record<string,unknown>>:[];
 const genericAdds=Array.isArray(rawAdds)?rawAdds as Array<Record<string,unknown>>:[];
 const deltaByKey=new Map<string,number>();
 const expectedKeys=new Set<string>();
 const seenGenericCuts=new Set<string>();
 const seenGenericAdds=new Set<string>();
 const register=(rows:Array<Record<string,unknown>>,phase:"CUT"|"ADD",field:"reduceSpendKopecks"|"additionalSpendKopecks",seen:Set<string>)=>{
   for(const row of rows){
     const listingId=row?.listingId;
     if(typeof listingId!=="string"||listingId.trim().length===0){blockers.push("generic_"+phase.toLowerCase()+"_listing_id_invalid");continue;}
     if(seen.has(listingId)){blockers.push("duplicate_generic_"+phase.toLowerCase()+":"+listingId);continue;}
     seen.add(listingId);
     const amount=row[field];
     if(!positiveInt(amount)){blockers.push("generic_"+phase.toLowerCase()+"_amount_invalid:"+listingId);continue;}
     const key=phase+":"+listingId;
     expectedKeys.add(key);
     deltaByKey.set(key,phase==="CUT"?-amount:amount);
   }
 };
 register(genericCuts,"CUT","reduceSpendKopecks",seenGenericCuts);
 register(genericAdds,"ADD","additionalSpendKopecks",seenGenericAdds);
 const targetKeys=new Set<string>();
 const children:PromotionChildMutation[]=[];
 for(const target of input.targets){
   const key=target.phase+":"+target.listingId;
   if(targetKeys.has(key)){blockers.push("duplicate_explicit_target:"+key);continue;}
   targetKeys.add(key);
   if(!expectedKeys.has(key)){blockers.push("unexpected_explicit_target:"+key);continue;}
   try{
     let operation:PromotionChildMutation["operation"]; let payload:Readonly<Record<string,unknown>>;
     if(target.mode==="manual"){operation="SET_MANUAL";payload=buildCpxManualMutation(target) as unknown as Readonly<Record<string,unknown>>;}
     else if(target.mode==="auto"){operation="SET_AUTO";payload=buildCpxAutoMutation(target) as unknown as Readonly<Record<string,unknown>>;}
     else {operation="REMOVE";payload=buildCpxRemoveMutation(target) as unknown as Readonly<Record<string,unknown>>;}
     const delta=deltaByKey.get(key);
     if(delta===undefined){blockers.push("missing_financial_delta:"+key);continue;}
     children.push({id:hash([input.plan.id,key,payload]),listingId:target.listingId,itemId:target.itemID,phase:target.phase,operation,payload,financialDeltaKopecks:delta});
   }catch{blockers.push("invalid_explicit_cpx_target:"+key);}
 }
 for(const key of expectedKeys) if(!targetKeys.has(key)) blockers.push("explicit_cpx_target_required:"+key);
 let additional=0;
 for(const child of children.filter(c=>c.phase==="ADD")){
   const next=addSafe(additional,Math.max(0,child.financialDeltaKopecks));
   if(next===undefined){blockers.push("additional_commitment_exceeds_safe_money_range");break;}
   additional=next;
 }
 if(input.plan.maxCommitmentKopecks!==undefined&&!nonnegativeInt(input.plan.maxCommitmentKopecks)) blockers.push("invalid_parent_financial_commitment");
 if(input.plan.maxCommitmentKopecks!==undefined&&nonnegativeInt(input.plan.maxCommitmentKopecks)&&additional>input.plan.maxCommitmentKopecks) blockers.push("child_commitment_exceeds_parent_cap");
 children.sort((a,b)=>a.phase===b.phase?a.listingId.localeCompare(b.listingId):a.phase==="CUT"?-1:1);
 return {parentActionPlanId:input.plan.id,children,cutCount:children.filter(c=>c.phase==="CUT").length,addCount:children.filter(c=>c.phase==="ADD").length,maximumAdditionalCommitmentKopecks:additional,executionOrder:"CUT_BEFORE_ADD",reconciliationRule:"ALL_CHILDREN_EXACT_STATE",executable:false,blockers};
}
