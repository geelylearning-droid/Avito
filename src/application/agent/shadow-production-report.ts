import type { EconomicSnapshot } from "../analytics/economic-snapshot.js";
import type { PortfolioOptimizationResult } from "./portfolio-optimizer.js";

export interface ShadowProductionReport {
  generatedAt:string;
  mode:"SHADOW";
  analyzedListings:number;
  agencyEconomics:{basis:"OBSERVED_LISTING_COHORTS_NOT_CAUSAL";listingCount:number;spend:{knownKopecks:number;listingsWithKnownValue:number;listingsWithoutKnownValue:number};attributedContributionMargin:{knownKopecks:number;listingsWithKnownValue:number;listingsWithoutKnownValue:number};netAfterAvitoSpend:{knownKopecks:number;comparableListings:number};romiEligible:{listings:number;spendKopecks:number;attributedContributionMarginKopecks:number}};
  economics:{fullRomi:number;downstreamProxy:number;platformOnly:number;insufficientData:number;knownSpendKopecks:number;knownMarginKopecks:number;romiEligibleListings:number;romiEligibleSpendKopecks:number;romiEligibleMarginKopecks:number;portfolioRomi?:number};
  attribution:{total:number;direct:number;ambiguous:number;unattributed:number;directRate:number};
  recommendations:Array<{listingId:string;economicStatus:string;budgetScalingEligible:boolean;decisionStatus:string;priorityScore:number}>;
  profitabilityRanking:{
    basis:"OBSERVED_FULL_ROMI_COHORTS_NOT_MARGINAL_CAUSAL";
    eligibleListings:number;
    excludedListings:number;
    rows:Array<{
      rank:number;listingId:string;spendKopecks:number;marginKopecks:number;
      netContributionAfterAvitoSpendKopecks:number;romi:number;
      qualifiedLeads?:number;costPerQualifiedLeadKopecks?:number;deals?:number;costPerDealKopecks?:number;
    }>;
  };
  moneyLeaks:Array<{listingId:string;spendKopecks:number;marginKopecks?:number;romi?:number;status:string;limitations:string[]}>;
  dataReadiness:{score:number;grade:"READY"|"PARTIAL"|"POOR";fullRomiShare:number;directFinancialAttributionRate:number};
  managementSummary:{moneyAtRiskKopecks:number;provenLossKopecks:number;unprovenSpendKopecks:number;message:string};
  blockers:string[];
}
export function buildShadowProductionReport(input:{optimization:PortfolioOptimizationResult;economicSnapshot:EconomicSnapshot;generatedAt:string}):ShadowProductionReport{
 const agencyEconomics:ShadowProductionReport["agencyEconomics"]={basis:"OBSERVED_LISTING_COHORTS_NOT_CAUSAL",listingCount:input.economicSnapshot.listings.size,spend:{knownKopecks:0,listingsWithKnownValue:0,listingsWithoutKnownValue:0},attributedContributionMargin:{knownKopecks:0,listingsWithKnownValue:0,listingsWithoutKnownValue:0},netAfterAvitoSpend:{knownKopecks:0,comparableListings:0},romiEligible:{listings:0,spendKopecks:0,attributedContributionMarginKopecks:0}};
 const safeAdd=(current:number,value:number,label:string):number=>{const total=current+value;if(!Number.isSafeInteger(total))throw new Error(`Agency economics ${label} exceeds safe integer precision`);return total;};
 const economics={fullRomi:0,downstreamProxy:0,platformOnly:0,insufficientData:0,knownSpendKopecks:0,knownMarginKopecks:0,romiEligibleListings:0,romiEligibleSpendKopecks:0,romiEligibleMarginKopecks:0} as ShadowProductionReport["economics"];
 for(const row of input.economicSnapshot.listings.values()){
   const e=row.unitEconomics;
   if(e.status==="FULL_ROMI") economics.fullRomi++; else if(e.status==="DOWNSTREAM_PROXY") economics.downstreamProxy++; else if(e.status==="PLATFORM_ONLY") economics.platformOnly++; else economics.insufficientData++;
   if(e.spendKopecks!==undefined){economics.knownSpendKopecks=safeAdd(economics.knownSpendKopecks,e.spendKopecks,"known spend");agencyEconomics.spend.knownKopecks=safeAdd(agencyEconomics.spend.knownKopecks,e.spendKopecks,"observed spend");agencyEconomics.spend.listingsWithKnownValue++;}
   if(e.marginKopecks!==undefined){economics.knownMarginKopecks=safeAdd(economics.knownMarginKopecks,e.marginKopecks,"known margin");agencyEconomics.attributedContributionMargin.knownKopecks=safeAdd(agencyEconomics.attributedContributionMargin.knownKopecks,e.marginKopecks,"attributed contribution margin");agencyEconomics.attributedContributionMargin.listingsWithKnownValue++;}
   if(e.spendKopecks!==undefined&&e.marginKopecks!==undefined){agencyEconomics.netAfterAvitoSpend.knownKopecks=safeAdd(agencyEconomics.netAfterAvitoSpend.knownKopecks,e.marginKopecks-e.spendKopecks,"net after Avito spend");agencyEconomics.netAfterAvitoSpend.comparableListings++;}
   if(e.status==="FULL_ROMI"&&e.spendKopecks!==undefined&&e.marginKopecks!==undefined){economics.romiEligibleListings++;economics.romiEligibleSpendKopecks=safeAdd(economics.romiEligibleSpendKopecks,e.spendKopecks,"ROMI-eligible spend");economics.romiEligibleMarginKopecks=safeAdd(economics.romiEligibleMarginKopecks,e.marginKopecks,"ROMI-eligible margin");}
 }
 agencyEconomics.spend.listingsWithoutKnownValue=agencyEconomics.listingCount-agencyEconomics.spend.listingsWithKnownValue;
 agencyEconomics.attributedContributionMargin.listingsWithoutKnownValue=agencyEconomics.listingCount-agencyEconomics.attributedContributionMargin.listingsWithKnownValue;
 agencyEconomics.romiEligible={listings:economics.romiEligibleListings,spendKopecks:economics.romiEligibleSpendKopecks,attributedContributionMarginKopecks:economics.romiEligibleMarginKopecks};
 if(economics.romiEligibleSpendKopecks>0) economics.portfolioRomi=(economics.romiEligibleMarginKopecks-economics.romiEligibleSpendKopecks)/economics.romiEligibleSpendKopecks;
 const a=input.economicSnapshot.financialAttribution.coverage;
 const blockers:string[]=[];
 const listingRows=[...input.economicSnapshot.listings.values()];
 const moneyLeaks=listingRows.filter(row=>row.unitEconomics.spendKopecks!==undefined&&row.unitEconomics.spendKopecks>0&&(row.unitEconomics.romi===undefined||row.unitEconomics.romi<=0)).map(row=>({listingId:row.listingId,spendKopecks:row.unitEconomics.spendKopecks!,...(row.unitEconomics.marginKopecks!==undefined?{marginKopecks:row.unitEconomics.marginKopecks}:{}),...(row.unitEconomics.romi!==undefined?{romi:row.unitEconomics.romi}:{}),status:row.unitEconomics.status,limitations:[...row.unitEconomics.limitations]})).sort((x,y)=>y.spendKopecks-x.spendKopecks);
 const profitabilityCandidates=listingRows.flatMap(row=>{
   const e=row.unitEconomics;
   if(e.status!=="FULL_ROMI"||e.spendKopecks===undefined||e.spendKopecks<=0||e.marginKopecks===undefined) return [];
   const romi=(e.marginKopecks-e.spendKopecks)/e.spendKopecks;
   if(!Number.isFinite(romi)) return [];
   return [{
     listingId:row.listingId,spendKopecks:e.spendKopecks,marginKopecks:e.marginKopecks,
     netContributionAfterAvitoSpendKopecks:e.marginKopecks-e.spendKopecks,romi,
     ...(e.qualifiedLeads===undefined?{}:{qualifiedLeads:e.qualifiedLeads}),
     ...(e.costPerQualifiedLeadKopecks===undefined?{}:{costPerQualifiedLeadKopecks:e.costPerQualifiedLeadKopecks}),
     ...(e.deals===undefined?{}:{deals:e.deals}),
     ...(e.costPerDealKopecks===undefined?{}:{costPerDealKopecks:e.costPerDealKopecks}),
   }];
 }).sort((a,b)=>b.romi-a.romi||b.netContributionAfterAvitoSpendKopecks-a.netContributionAfterAvitoSpendKopecks||a.listingId.localeCompare(b.listingId));
 const profitabilityRanking:ShadowProductionReport["profitabilityRanking"]={
   basis:"OBSERVED_FULL_ROMI_COHORTS_NOT_MARGINAL_CAUSAL",
   eligibleListings:profitabilityCandidates.length,
   excludedListings:listingRows.length-profitabilityCandidates.length,
   rows:profitabilityCandidates.map((row,index)=>({...row,rank:index+1})),
 };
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
 return{generatedAt:input.generatedAt,mode:"SHADOW",agencyEconomics,analyzedListings:input.optimization.analyzed,economics,attribution:{total:a.total,direct:a.direct,ambiguous:a.ambiguous,unattributed:a.unattributed,directRate:a.directRate},recommendations:input.optimization.queue.map(x=>({listingId:x.listingId,economicStatus:x.economicStatus ?? "INSUFFICIENT_DATA",budgetScalingEligible:x.budgetScalingEligible,decisionStatus:x.card.status,priorityScore:Number(x.priorityScore.toFixed(3))})),profitabilityRanking,moneyLeaks,dataReadiness,managementSummary,blockers};
}
