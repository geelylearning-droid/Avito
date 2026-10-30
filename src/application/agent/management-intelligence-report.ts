import type { ShadowProductionReport } from "./shadow-production-report.js";
import type { DecisionQualityScorecard } from "./decision-quality-scorecard.js";
import type { ShadowBudgetOpportunity } from "../promotion/shadow-opportunity-ranking.js";

export interface ManagementPriority {
 rank:number;kind:"STOP_LOSS"|"GROWTH"|"DATA_QUALITY"|"DECISION_PROCESS";listingId?:string;
 moneyKopecks?:number;confidence:"HIGH"|"MEDIUM"|"LOW";action:string;reason:string;executable:false;
}
export interface ManagementIntelligenceReport {
 generatedAt:string;mode:"SHADOW";
 headline:{moneyAtRiskKopecks:number;provenLossKopecks:number;unprovenSpendKopecks:number;trustedPortfolioRomi?:number;dataReadinessScore:number};
 priorities:ManagementPriority[];
 decisionQuality:DecisionQualityScorecard;
 blockers:string[];
}
export function buildManagementIntelligenceReport(input:{shadow:ShadowProductionReport;decisionQuality:DecisionQualityScorecard;opportunities?:readonly ShadowBudgetOpportunity[]}):ManagementIntelligenceReport{
 const priorities:Omit<ManagementPriority,"rank">[]=[];
 for(const leak of input.shadow.moneyLeaks){
   priorities.push({kind:"STOP_LOSS",listingId:leak.listingId,moneyKopecks:leak.spendKopecks,confidence:leak.romi!==undefined?"HIGH":"LOW",action:leak.romi!==undefined?"Review spend reduction candidate":"Resolve economic attribution before changing spend",reason:leak.romi!==undefined?`Observed ROMI ${leak.romi.toFixed(3)}`:"Paid traffic exists but ROMI is not proven",executable:false});
 }
 for(const o of input.opportunities??[]){
   if(o.evidence==="CAUSAL_VALIDATED")priorities.push({kind:"GROWTH",listingId:o.listingId,moneyKopecks:o.expectedAdditionalMarginKopecks,confidence:"HIGH",action:"Review incremental budget opportunity",reason:`Fresh causal evidence; marginal ROMI ${o.marginalRomI?.toFixed(3)??"unknown"}`,executable:false});
 }
 if(input.shadow.dataReadiness.grade!=="READY")priorities.push({kind:"DATA_QUALITY",confidence:input.shadow.dataReadiness.grade==="PARTIAL"?"MEDIUM":"HIGH",action:"Improve attribution and economic evidence coverage",reason:`Data readiness ${input.shadow.dataReadiness.score}/100`,executable:false});
 if(input.decisionQuality.total>0&&input.decisionQuality.evaluated===0)priorities.push({kind:"DECISION_PROCESS",confidence:"MEDIUM",action:"Close recommendation measurement loops",reason:"Recommendations exist but none has completed evaluation",executable:false});
 const kindWeight={STOP_LOSS:4,GROWTH:3,DATA_QUALITY:2,DECISION_PROCESS:1};
 const confidenceWeight={HIGH:3,MEDIUM:2,LOW:1};
 priorities.sort((a,b)=>kindWeight[b.kind]-kindWeight[a.kind]||confidenceWeight[b.confidence]-confidenceWeight[a.confidence]||(b.moneyKopecks??0)-(a.moneyKopecks??0));
 return{generatedAt:input.shadow.generatedAt,mode:"SHADOW",headline:{moneyAtRiskKopecks:input.shadow.managementSummary.moneyAtRiskKopecks,provenLossKopecks:input.shadow.managementSummary.provenLossKopecks,unprovenSpendKopecks:input.shadow.managementSummary.unprovenSpendKopecks,...(input.shadow.economics.portfolioRomi!==undefined?{trustedPortfolioRomi:input.shadow.economics.portfolioRomi}:{}),dataReadinessScore:input.shadow.dataReadiness.score},priorities:priorities.slice(0,20).map((x,i)=>({...x,rank:i+1})),decisionQuality:input.decisionQuality,blockers:[...input.shadow.blockers]};
}
