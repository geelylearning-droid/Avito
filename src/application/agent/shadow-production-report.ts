import type { EconomicSnapshot } from "../analytics/economic-snapshot.js";
import type { PortfolioOptimizationResult } from "./portfolio-optimizer.js";

export interface ShadowProductionReport {
  generatedAt:string;
  mode:"SHADOW";
  analyzedListings:number;
  economics:{fullRomi:number;downstreamProxy:number;platformOnly:number;insufficientData:number;knownSpendKopecks:number;knownMarginKopecks:number;romiEligibleListings:number;romiEligibleSpendKopecks:number;romiEligibleMarginKopecks:number;portfolioRomi?:number};
  attribution:{total:number;direct:number;ambiguous:number;unattributed:number;directRate:number};
  recommendations:Array<{listingId:string;economicStatus:string;budgetScalingEligible:boolean;decisionStatus:string;priorityScore:number}>;
  moneyLeaks:Array<{listingId:string;spendKopecks:number;marginKopecks?:number;romi?:number;status:string;limitations:string[]}>;
  dataReadiness:{score:number;grade:"READY"|"PARTIAL"|"POOR";fullRomiShare:number;directFinancialAttributionRate:number};
  managementSummary:{moneyAtRiskKopecks:number;provenLossKopecks:number;unprovenSpendKopecks:number;message:string};
  blockers:string[];
}
export function buildShadowProductionReport(input:{optimization:PortfolioOptimizationResult;economicSnapshot:EconomicSnapshot;generatedAt:string}):ShadowProductionReport{
 const economics={fullRomi:0,downstreamProxy:0,platformOnly:0,insufficientData:0,knownSpendKopecks:0,knownMarginKopecks:0,romiEligibleListings:0,romiEligibleSpendKopecks:0,romiEligibleMarginKopecks:0} as ShadowProductionReport["economics"];
 for(const row of input.economicSnapshot.listings.values()){
   const e=row.unitEconomics;
   if(e.status==="FULL_ROMI") economics.fullRomi++; else if(e.status==="DOWNSTREAM_PROXY") economics.downstreamProxy++; else if(e.status==="PLATFORM_ONLY") economics.platformOnly++; else economics.insufficientData++;
   if(e.spendKopecks!==undefined) economics.knownSpendKopecks+=e.spendKopecks;
   if(e.marginKopecks!==undefined) economics.knownMarginKopecks+=e.marginKopecks;
   if(e.status==="FULL_ROMI"&&e.spendKopecks!==undefined&&e.marginKopecks!==undefined){economics.romiEligibleListings++;economics.romiEligibleSpendKopecks+=e.spendKopecks;economics.romiEligibleMarginKopecks+=e.marginKopecks;}
 }
 if(economics.romiEligibleSpendKopecks>0) economics.portfolioRomi=(economics.romiEligibleMarginKopecks-economics.romiEligibleSpendKopecks)/economics.romiEligibleSpendKopecks;
 const a=input.economicSnapshot.financialAttribution.coverage;
 const blockers:string[]=[];
 const listingRows=[...input.economicSnapshot.listings.values()];
 const moneyLeaks=listingRows.filter(row=>row.unitEconomics.spendKopecks!==undefined&&row.unitEconomics.spendKopecks>0&&(row.unitEconomics.romi===undefined||row.unitEconomics.romi<=0)).map(row=>({listingId:row.listingId,spendKopecks:row.unitEconomics.spendKopecks!,...(row.unitEconomics.marginKopecks!==undefined?{marginKopecks:row.unitEconomics.marginKopecks}:{}),...(row.unitEconomics.romi!==undefined?{romi:row.unitEconomics.romi}:{}),status:row.unitEconomics.status,limitations:[...row.unitEconomics.limitations]})).sort((x,y)=>y.spendKopecks-x.spendKopecks);
 const fullRomiShare=listingRows.length===0?0:economics.fullRomi/listingRows.length;
 const directFinancialAttributionRate=a.total===0?0:a.directRate;
 const readinessScore=Math.round(100*(0.6*fullRomiShare+0.4*directFinancialAttributionRate));
 const dataReadiness={score:readinessScore,grade:(readinessScore>=80?"READY":readinessScore>=50?"PARTIAL":"POOR") as "READY"|"PARTIAL"|"POOR",fullRomiShare,directFinancialAttributionRate};
 const moneyAtRiskKopecks=moneyLeaks.reduce((sum,x)=>sum+x.spendKopecks,0);
 const provenLossKopecks=moneyLeaks.reduce((sum,x)=>x.romi!==undefined&&x.marginKopecks!==undefined?sum+Math.max(0,x.spendKopecks-x.marginKopecks):sum,0);
 const unprovenSpendKopecks=moneyLeaks.reduce((sum,x)=>x.romi===undefined?sum+x.spendKopecks:sum,0);
 const managementSummary={moneyAtRiskKopecks,provenLossKopecks,unprovenSpendKopecks,message:moneyAtRiskKopecks===0?"Shadow mode не обнаружил рекламных расходов под экономическим риском.":`Под экономическим риском ${moneyAtRiskKopecks} коп.: доказанный отрицательный вклад ${provenLossKopecks} коп., расходы без доказанного ROMI ${unprovenSpendKopecks} коп.`};
 if(a.total===0) blockers.push("no_financial_outcomes");
 else if(a.directRate<1) blockers.push("financial_attribution_not_fully_direct");
 if(economics.insufficientData>0) blockers.push("listings_with_insufficient_economic_data");
 if(economics.fullRomi===0) blockers.push("no_listing_with_full_romi");
 return{generatedAt:input.generatedAt,mode:"SHADOW",analyzedListings:input.optimization.analyzed,economics,attribution:{total:a.total,direct:a.direct,ambiguous:a.ambiguous,unattributed:a.unattributed,directRate:a.directRate},recommendations:input.optimization.queue.map(x=>({listingId:x.listingId,economicStatus:x.economicStatus ?? "INSUFFICIENT_DATA",budgetScalingEligible:x.budgetScalingEligible,decisionStatus:x.card.status,priorityScore:Number(x.priorityScore.toFixed(3))})),moneyLeaks,dataReadiness,managementSummary,blockers};
}
