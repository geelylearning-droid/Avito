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
 if(!value||!/^\d+$/.test(value))return undefined;
 const n=Number(value);return Number.isSafeInteger(n)&&n>0?n:undefined;
}
function money(value:unknown):value is number{return Number.isSafeInteger(value)&&(value as number)>=0;}

export function decomposePromotionBudgetPlan(input:{
 plan:ActionPlan;
 listings:readonly Listing[];
 currentSpendKopecksByListing:Readonly<Record<string,number>>;
}):PromotionOperationDecomposition{
 const blockers:string[]=[];
 if(input.plan.actionType!=="AVITO_REALLOCATE_PROMOTION_BUDGET") blockers.push("unsupported_action_type");
 const payload=input.plan.payload as Record<string,unknown>;
 const cuts=Array.isArray(payload.cuts)?payload.cuts as Array<Record<string,unknown>>:[];
 const allocations=Array.isArray(payload.allocations)?payload.allocations as Array<Record<string,unknown>>:[];
 const listingById=new Map(input.listings.map(x=>[x.id,x]));
 const operations:PromotionOperation[]=[];

 const resolve=(listingId:unknown)=>{
   if(typeof listingId!=="string"||!listingId)return undefined;
   const listing=listingById.get(listingId);
   const itemId=positiveItemId(listing?.externalItemId);
   if(!listing)blockers.push("listing_not_found:"+listingId);
   else if(!itemId)blockers.push("external_item_id_missing_or_invalid:"+listingId);
   return listing&&itemId?{listing,itemId}:undefined;
 };

 for(const cut of cuts){
   const resolved=resolve(cut.listingId);
   if(!resolved)continue;
   if(!money(cut.reduceSpendKopecks)||cut.reduceSpendKopecks<=0){blockers.push("invalid_cut_amount:"+resolved.listing.id);continue;}
   const current=input.currentSpendKopecksByListing[resolved.listing.id];
   if(!money(current)){blockers.push("current_spend_missing_or_invalid:"+resolved.listing.id);continue;}
   const target=current-cut.reduceSpendKopecks;
   if(target<0){blockers.push("cut_exceeds_current_spend:"+resolved.listing.id);continue;}
   operations.push({listingId:resolved.listing.id,itemId:resolved.itemId,phase:"CUT",deltaSpendKopecks:-cut.reduceSpendKopecks,targetSpendKopecks:target});
 }

 for(const allocation of allocations){
   const resolved=resolve(allocation.listingId);
   if(!resolved)continue;
   if(!money(allocation.additionalSpendKopecks)||allocation.additionalSpendKopecks<=0){blockers.push("invalid_add_amount:"+resolved.listing.id);continue;}
   const current=input.currentSpendKopecksByListing[resolved.listing.id];
   if(!money(current)){blockers.push("current_spend_missing_or_invalid:"+resolved.listing.id);continue;}
   const priorCut=operations.find(x=>x.listingId===resolved.listing.id&&x.phase==="CUT");
   const base=priorCut?.targetSpendKopecks??current;
   operations.push({listingId:resolved.listing.id,itemId:resolved.itemId,phase:"ADD",deltaSpendKopecks:allocation.additionalSpendKopecks,targetSpendKopecks:base+allocation.additionalSpendKopecks});
 }

 const releasedBudgetKopecks=operations.filter(x=>x.phase==="CUT").reduce((s,x)=>s-x.deltaSpendKopecks,0);
 const addedBudgetKopecks=operations.filter(x=>x.phase==="ADD").reduce((s,x)=>s+x.deltaSpendKopecks,0);
 const declaredReleased=payload.releasedBudgetKopecks;
 if(declaredReleased!==undefined&&(!money(declaredReleased)||declaredReleased!==releasedBudgetKopecks))blockers.push("released_budget_mismatch");
 if(input.plan.maxCommitmentKopecks!==undefined&&addedBudgetKopecks>input.plan.maxCommitmentKopecks+releasedBudgetKopecks)blockers.push("financial_commitment_exceeded");
 if(payload.netNewBudgetKopecks!==undefined&&money(payload.netNewBudgetKopecks)&&addedBudgetKopecks-releasedBudgetKopecks>payload.netNewBudgetKopecks)blockers.push("net_new_budget_exceeded");

 operations.sort((a,b)=>a.phase===b.phase?a.listingId.localeCompare(b.listingId):a.phase==="CUT"?-1:1);
 return{ready:blockers.length===0,blockers,operations,releasedBudgetKopecks,addedBudgetKopecks};
}
