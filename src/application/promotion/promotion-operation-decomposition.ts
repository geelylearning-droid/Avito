import type { ActionPlan, Listing } from "../../domain/model.js";

export interface PromotionOperation {
  listingId:string;
  itemId:number;
  phase:"CUT"|"ADD";
  deltaSpendKopecks:number;
  targetSpendKopecks:number;
}

export interface PromotionOperationDecomposition {
  ready:boolean;
  blockers:string[];
  operations:PromotionOperation[];
  releasedBudgetKopecks:number;
  addedBudgetKopecks:number;
}

function positiveItemId(value:string|undefined):number|undefined{
 if(!value||!/^\\d+$/.test(value))return undefined;
 const n=Number(value);return Number.isSafeInteger(n)&&n>0?n:undefined;
}
function money(value:unknown):value is number{return Number.isSafeInteger(value)&&(value as number)>=0;}
function positiveMoney(value:unknown):value is number{return money(value)&&(value as number)>0;}
function addSafe(total:number,value:number):number|undefined{
 const next=total+value;
 return Number.isSafeInteger(next)?next:undefined;
}

export function decomposePromotionBudgetPlan(input:{
 plan:ActionPlan;
 listings:readonly Listing[];
 currentSpendKopecksByListing:Readonly<Record<string,number>>;
}):PromotionOperationDecomposition{
 const blockers:string[]=[];
 if(input.plan.actionType!=="AVITO_REALLOCATE_PROMOTION_BUDGET") blockers.push("unsupported_action_type");
 const payload=input.plan.payload as Record<string,unknown>;
 const cuts=payload.cuts;
 const allocations=payload.allocations;
 if(!Array.isArray(cuts)) blockers.push("cuts_payload_missing_or_invalid");
 if(!Array.isArray(allocations)) blockers.push("allocations_payload_missing_or_invalid");
 const cutRows=Array.isArray(cuts)?cuts as Array<Record<string,unknown>>:[];
 const allocationRows=Array.isArray(allocations)?allocations as Array<Record<string,unknown>>:[];
 const listingById=new Map(input.listings.map(x=>[x.id,x]));
 const operations:PromotionOperation[]=[];
 const seenCuts=new Set<string>();
 const seenAdds=new Set<string>();

 const resolve=(listingId:unknown)=>{
   if(typeof listingId!=="string"||listingId.trim().length===0){blockers.push("listing_id_missing_or_invalid");return undefined;}
   const listing=listingById.get(listingId);
   const itemId=positiveItemId(listing?.externalItemId);
   if(!listing)blockers.push("listing_not_found:"+listingId);
   else if(!itemId)blockers.push("external_item_id_missing_or_invalid:"+listingId);
   return listing&&itemId?{listing,itemId}:undefined;
 };

 for(const cut of cutRows){
   const resolved=resolve(cut?.listingId);
   if(!resolved)continue;
   if(seenCuts.has(resolved.listing.id)){blockers.push("duplicate_cut_listing:"+resolved.listing.id);continue;}
   seenCuts.add(resolved.listing.id);
   if(!positiveMoney(cut.reduceSpendKopecks)){blockers.push("invalid_cut_amount:"+resolved.listing.id);continue;}
   const current=input.currentSpendKopecksByListing[resolved.listing.id];
   if(!money(current)){blockers.push("current_spend_missing_or_invalid:"+resolved.listing.id);continue;}
   const target=current-cut.reduceSpendKopecks;
   if(target<0){blockers.push("cut_exceeds_current_spend:"+resolved.listing.id);continue;}
   operations.push({listingId:resolved.listing.id,itemId:resolved.itemId,phase:"CUT",deltaSpendKopecks:-cut.reduceSpendKopecks,targetSpendKopecks:target});
 }

 for(const allocation of allocationRows){
   const resolved=resolve(allocation?.listingId);
   if(!resolved)continue;
   if(seenAdds.has(resolved.listing.id)){blockers.push("duplicate_add_listing:"+resolved.listing.id);continue;}
   seenAdds.add(resolved.listing.id);
   if(!positiveMoney(allocation.additionalSpendKopecks)){blockers.push("invalid_add_amount:"+resolved.listing.id);continue;}
   const current=input.currentSpendKopecksByListing[resolved.listing.id];
   if(!money(current)){blockers.push("current_spend_missing_or_invalid:"+resolved.listing.id);continue;}
   const priorCut=operations.find(x=>x.listingId===resolved.listing.id&&x.phase==="CUT");
   const base=priorCut?.targetSpendKopecks??current;
   const target=addSafe(base,allocation.additionalSpendKopecks);
   if(target===undefined){blockers.push("target_spend_exceeds_safe_money_range:"+resolved.listing.id);continue;}
   operations.push({listingId:resolved.listing.id,itemId:resolved.itemId,phase:"ADD",deltaSpendKopecks:allocation.additionalSpendKopecks,targetSpendKopecks:target});
 }

 let releasedBudgetKopecks=0;
 for(const op of operations.filter(x=>x.phase==="CUT")){
   const next=addSafe(releasedBudgetKopecks,-op.deltaSpendKopecks);
   if(next===undefined){blockers.push("released_budget_exceeds_safe_money_range");break;}
   releasedBudgetKopecks=next;
 }
 let addedBudgetKopecks=0;
 for(const op of operations.filter(x=>x.phase==="ADD")){
   const next=addSafe(addedBudgetKopecks,op.deltaSpendKopecks);
   if(next===undefined){blockers.push("added_budget_exceeds_safe_money_range");break;}
   addedBudgetKopecks=next;
 }
 const declaredReleased=payload.releasedBudgetKopecks;
 if(declaredReleased!==undefined&&(!money(declaredReleased)||declaredReleased!==releasedBudgetKopecks))blockers.push("released_budget_mismatch");
 if(input.plan.maxCommitmentKopecks!==undefined&&!money(input.plan.maxCommitmentKopecks))blockers.push("invalid_parent_financial_commitment");
 if(input.plan.maxCommitmentKopecks!==undefined&&money(input.plan.maxCommitmentKopecks)){
   const ceiling=addSafe(input.plan.maxCommitmentKopecks,releasedBudgetKopecks);
   if(ceiling===undefined)blockers.push("financial_ceiling_exceeds_safe_money_range");
   else if(addedBudgetKopecks>ceiling)blockers.push("financial_commitment_exceeded");
 }
 if(payload.netNewBudgetKopecks!==undefined){
   if(!money(payload.netNewBudgetKopecks))blockers.push("invalid_net_new_budget");
   else if(addedBudgetKopecks-releasedBudgetKopecks>payload.netNewBudgetKopecks)blockers.push("net_new_budget_exceeded");
 }

 operations.sort((a,b)=>a.phase===b.phase?a.listingId.localeCompare(b.listingId):a.phase==="CUT"?-1:1);
 return{ready:blockers.length===0,blockers,operations,releasedBudgetKopecks,addedBudgetKopecks};
}
