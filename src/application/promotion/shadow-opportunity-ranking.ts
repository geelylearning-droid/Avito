import type { BudgetOpportunity, RankedBudgetOpportunity } from "./budget-optimizer.js";
import { rankBudgetOpportunities } from "./budget-optimizer.js";
import type { PromotionPattern } from "../experiments/pattern-knowledge.js";

export interface ShadowBudgetOpportunity {
 listingId:string;
 evidence:"CAUSAL_VALIDATED"|"OBSERVATIONAL_HYPOTHESIS"|"INSUFFICIENT_DATA";
 currentSpendKopecks:number;
 proposedAdditionalSpendKopecks:number;
 confidence:string;
 executable:false;
 expectedAdditionalMarginKopecks?:number;
 marginalRomI?:number;
 reason:string;
}
export function buildShadowOpportunityRanking(input:{opportunities:readonly BudgetOpportunity[];createdAt:string;validatedPatterns?:readonly PromotionPattern[]}):ShadowBudgetOpportunity[]{
 const causal=rankBudgetOpportunities({availableAdditionalBudgetKopecks:Number.MAX_SAFE_INTEGER,opportunities:input.opportunities,decisionId:"shadow",createdAt:input.createdAt,expiresAt:input.createdAt,requiresApproval:true,validatedPatterns:input.validatedPatterns});
 const byId=new Map<string,RankedBudgetOpportunity>(causal.map(x=>[x.listingId,x]));
 const rows:ShadowBudgetOpportunity[]=input.opportunities.map(o=>{
   const ranked=byId.get(o.listingId);
   if(ranked)return{listingId:o.listingId,evidence:"CAUSAL_VALIDATED" as const,currentSpendKopecks:o.currentSpendKopecks,proposedAdditionalSpendKopecks:o.proposedAdditionalSpendKopecks,confidence:o.confidence,executable:false as const,expectedAdditionalMarginKopecks:ranked.expectedAdditionalMarginKopecks,marginalRomI:ranked.marginalRomI,reason:"validated randomized dose-response evidence"};
   const hasBusinessInputs=o.economicValuePerDealKopecks>0&&o.expectedAdditionalImpressions>0&&o.confidence!=="INSUFFICIENT_DATA";
   return{listingId:o.listingId,evidence:hasBusinessInputs?"OBSERVATIONAL_HYPOTHESIS":"INSUFFICIENT_DATA",currentSpendKopecks:o.currentSpendKopecks,proposedAdditionalSpendKopecks:o.proposedAdditionalSpendKopecks,confidence:o.confidence,executable:false as const,reason:hasBusinessInputs?"historical funnel suggests an opportunity but causal response is not validated":"not enough economic evidence to estimate marginal return"};
 });
 const rank:Record<ShadowBudgetOpportunity["evidence"],number>={CAUSAL_VALIDATED:2,OBSERVATIONAL_HYPOTHESIS:1,INSUFFICIENT_DATA:0};
 return rows.sort((a,b)=>{const r=rank[b.evidence]-rank[a.evidence];if(r!==0)return r;return (b.marginalRomI??-Infinity)-(a.marginalRomI??-Infinity);});
}
