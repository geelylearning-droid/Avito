import type { FunnelSnapshot } from "./funnel.js";
import type { AttributionCoverage } from "./crm-attribution.js";

export interface ListingUnitEconomics {
  listingId:string;
  spendKopecks?:number;
  contacts?:number;
  qualifiedLeads?:number;
  viewings?:number;
  reservations?:number;
  deals?:number;
  marginKopecks?:number;
  costPerContactKopecks?:number;
  costPerQualifiedLeadKopecks?:number;
  costPerViewingKopecks?:number;
  costPerReservationKopecks?:number;
  costPerDealKopecks?:number;
  contactToQualifiedRate?:number;
  qualifiedToViewingRate?:number;
  viewingToReservationRate?:number;
  reservationToDealRate?:number;
  romi?:number;
  status:"FULL_ROMI"|"DOWNSTREAM_PROXY"|"PLATFORM_ONLY"|"INSUFFICIENT_DATA";
  limitations:string[];
}

function ratio(n:number|undefined,d:number|undefined):number|undefined {
 if(n===undefined||d===undefined||d<=0)return undefined;
 const v=n/d; return Number.isFinite(v)&&v>=0?v:undefined;
}

export function buildListingUnitEconomics(f:FunnelSnapshot, attribution?:AttributionCoverage):ListingUnitEconomics {
 const limitations:string[]=[];
 if(f.spendKopecks===undefined) limitations.push("spend_unknown");
 if(f.qualifiedLeads===undefined) limitations.push("qualified_leads_unknown");
 if(f.deals===undefined) limitations.push("deals_unknown");
 if(f.marginKopecks===undefined) limitations.push("margin_unknown");
 if(!attribution&&f.deals!==undefined) limitations.push("outcome_attribution_unknown");
 if(attribution&&attribution.total>0&&attribution.attributedRate<1) limitations.push("outcome_attribution_incomplete");
 if(attribution&&attribution.total>0&&attribution.directRate<1) limitations.push("outcome_attribution_not_fully_direct");
 const romi=f.spendKopecks!==undefined&&f.spendKopecks>0&&f.marginKopecks!==undefined
   ? (f.marginKopecks-f.spendKopecks)/f.spendKopecks : undefined;
 const attributionEligible=f.deals===undefined||Boolean(attribution&&attribution.total>0&&attribution.attributedRate===1&&attribution.directRate===1);
 const status:ListingUnitEconomics["status"]=romi!==undefined&&f.deals!==undefined&&attributionEligible
   ?"FULL_ROMI":f.qualifiedLeads!==undefined||f.viewings!==undefined||f.reservations!==undefined||f.deals!==undefined
   ?"DOWNSTREAM_PROXY":f.spendKopecks!==undefined&&(f.contacts!==undefined||f.views!==undefined)
   ?"PLATFORM_ONLY":"INSUFFICIENT_DATA";
 return {
  listingId:f.listingId,spendKopecks:f.spendKopecks,contacts:f.contacts,qualifiedLeads:f.qualifiedLeads,
  viewings:f.viewings,reservations:f.reservations,deals:f.deals,marginKopecks:f.marginKopecks,
  costPerContactKopecks:ratio(f.spendKopecks,f.contacts),
  costPerQualifiedLeadKopecks:ratio(f.spendKopecks,f.qualifiedLeads),
  costPerViewingKopecks:ratio(f.spendKopecks,f.viewings),
  costPerReservationKopecks:ratio(f.spendKopecks,f.reservations),
  costPerDealKopecks:ratio(f.spendKopecks,f.deals),
  contactToQualifiedRate:ratio(f.qualifiedLeads,f.contacts),
  qualifiedToViewingRate:ratio(f.viewings,f.qualifiedLeads),
  viewingToReservationRate:ratio(f.reservations,f.viewings),
  reservationToDealRate:ratio(f.deals,f.reservations),
  romi,status,limitations,
 };
}


export interface MarginalRomiEstimate {
  listingId:string;
  additionalSpendKopecks:number;
  expectedIncrementalMarginKopecks?:number;
  marginalRomi?:number;
  confidence:number;
  eligible:boolean;
  reason?:string;
}

export function estimateMarginalRomi(input:{
  economics:ListingUnitEconomics;
  additionalSpendKopecks:number;
  expectedIncrementalDeals?:number;
  marginPerIncrementalDealKopecks?:number;
  confidence:number;
}):MarginalRomiEstimate {
  if(!Number.isSafeInteger(input.additionalSpendKopecks)||input.additionalSpendKopecks<=0) throw new Error("additional spend must be positive");
  if(!Number.isFinite(input.confidence)||input.confidence<0||input.confidence>1) throw new Error("confidence must be between zero and one");
  const base={listingId:input.economics.listingId,additionalSpendKopecks:input.additionalSpendKopecks,confidence:input.confidence};
  if(input.economics.status!=="FULL_ROMI") return {...base,eligible:false,reason:"full_romi_history_required"};
  if(input.expectedIncrementalDeals===undefined||input.marginPerIncrementalDealKopecks===undefined) return {...base,eligible:false,reason:"incremental_outcome_estimate_required"};
  if(!Number.isFinite(input.expectedIncrementalDeals)||input.expectedIncrementalDeals<0||!Number.isSafeInteger(input.marginPerIncrementalDealKopecks)||input.marginPerIncrementalDealKopecks<0) throw new Error("invalid incremental estimate");
  const expectedIncrementalMarginKopecks=Math.round(input.expectedIncrementalDeals*input.marginPerIncrementalDealKopecks);
  const marginalRomi=(expectedIncrementalMarginKopecks-input.additionalSpendKopecks)/input.additionalSpendKopecks;
  return {...base,expectedIncrementalMarginKopecks,marginalRomi,eligible:marginalRomi>0,...(marginalRomi>0?{}:{reason:"non_positive_marginal_romi"})};
}
