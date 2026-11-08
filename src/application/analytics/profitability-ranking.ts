export interface ProfitabilityRankingCandidate {
  listingId:string;
  status:string;
  spendKopecks:number|null;
  marginKopecks:number|null;
  romi:number|null;
  qualifiedLeads?:number|null;
  costPerQualifiedLeadKopecks?:number|null;
  deals?:number|null;
  costPerDealKopecks?:number|null;
}
export interface ProfitabilityRankingRow {
  rank:number;
  listingId:string;
  spendKopecks:number;
  marginKopecks:number;
  netContributionAfterAvitoSpendKopecks:number;
  romi:number;
  qualifiedLeads?:number;
  costPerQualifiedLeadKopecks?:number;
  deals?:number;
  costPerDealKopecks?:number;
}
export function buildProfitabilityRanking(candidates:readonly ProfitabilityRankingCandidate[]){
  const eligible=candidates.flatMap(candidate=>{
    if(candidate.status!=="FULL_ROMI"||candidate.spendKopecks===null||candidate.spendKopecks<=0
      ||candidate.marginKopecks===null||candidate.romi===null||!Number.isFinite(candidate.romi))return [];
    return [{
      listingId:candidate.listingId,spendKopecks:candidate.spendKopecks,marginKopecks:candidate.marginKopecks,
      netContributionAfterAvitoSpendKopecks:candidate.marginKopecks-candidate.spendKopecks,romi:candidate.romi,
      ...(candidate.qualifiedLeads==null?{}:{qualifiedLeads:candidate.qualifiedLeads}),
      ...(candidate.costPerQualifiedLeadKopecks==null?{}:{costPerQualifiedLeadKopecks:candidate.costPerQualifiedLeadKopecks}),
      ...(candidate.deals==null?{}:{deals:candidate.deals}),
      ...(candidate.costPerDealKopecks==null?{}:{costPerDealKopecks:candidate.costPerDealKopecks}),
    }];
  }).sort((a,b)=>b.romi-a.romi||b.netContributionAfterAvitoSpendKopecks-a.netContributionAfterAvitoSpendKopecks||a.listingId.localeCompare(b.listingId));
  return {
    basis:"OBSERVED_FULL_ROMI_COHORTS_NOT_MARGINAL_CAUSAL" as const,
    eligibleListings:eligible.length,
    excludedListings:candidates.length-eligible.length,
    rows:eligible.map((row,index)=>({...row,rank:index+1})),
  };
}
