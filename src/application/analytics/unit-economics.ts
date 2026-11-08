import type { FunnelSnapshot } from "./funnel.js";
export interface FinancialAttributionCoverage {
  total: number;
  attributed: number;
  direct: number;
  inferred: number;
  ambiguous: number;
  unattributed: number;
  attributedRate: number;
  directRate: number;
  globalCoverageComplete?: boolean;
}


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

export function buildListingUnitEconomics(f:FunnelSnapshot, attribution?:FinancialAttributionCoverage, marginKopecks?:number, financialDealCount?:number):ListingUnitEconomics {
 const limitations:string[]=[];
 if(f.spendKopecks===undefined) limitations.push("spend_unknown");
 if(f.qualifiedLeads===undefined) limitations.push("qualified_leads_unknown");
 if(f.deals===undefined) limitations.push("deals_unknown");
 if(marginKopecks===undefined) limitations.push("margin_unknown");
 if(financialDealCount!==undefined && f.deals!==undefined && financialDealCount!==f.deals) limitations.push("financial_deal_count_mismatch");
 if(f.crmDealStageCount!==undefined && f.deals!==undefined && f.crmDealStageCount>f.deals) limitations.push("crm_deal_stage_exceeds_financial_records");
 if(!attribution&&f.deals!==undefined) limitations.push("outcome_attribution_unknown");
 if(attribution&&attribution.total>0&&attribution.attributedRate<1) limitations.push("outcome_attribution_incomplete");
 if(attribution&&attribution.total>0&&attribution.directRate<1) limitations.push("outcome_attribution_not_fully_direct");
 if(attribution?.globalCoverageComplete===false) limitations.push("global_financial_attribution_incomplete");
 const financialDealCountMatches=(financialDealCount===undefined||f.deals===undefined||financialDealCount===f.deals)
   && !(f.crmDealStageCount!==undefined&&f.deals!==undefined&&f.crmDealStageCount>f.deals);
 const romi=f.spendKopecks!==undefined&&f.spendKopecks>0&&marginKopecks!==undefined&&financialDealCountMatches
   ? (marginKopecks-f.spendKopecks)/f.spendKopecks : undefined;
 const attributionEligible=f.deals===undefined||Boolean(attribution&&(attribution.total===0?attribution.globalCoverageComplete===true:attribution.attributedRate===1&&attribution.directRate===1&&attribution.globalCoverageComplete!==false));
 const status:ListingUnitEconomics["status"]=romi!==undefined&&f.deals!==undefined&&attributionEligible
   ?"FULL_ROMI":f.qualifiedLeads!==undefined||f.viewings!==undefined||f.reservations!==undefined||f.deals!==undefined
   ?"DOWNSTREAM_PROXY":f.spendKopecks!==undefined&&(f.contacts!==undefined||f.views!==undefined)
   ?"PLATFORM_ONLY":"INSUFFICIENT_DATA";
 return {
  listingId:f.listingId,spendKopecks:f.spendKopecks,contacts:f.contacts,qualifiedLeads:f.qualifiedLeads,
  viewings:f.viewings,reservations:f.reservations,deals:f.deals,marginKopecks,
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
