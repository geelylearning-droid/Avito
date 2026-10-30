import type { ShadowProductionReport } from "./shadow-production-report.js";

export interface ShadowMeasurementPoint {
  runId:string;
  generatedAt:string;
  portfolioRomi?:number;
  knownSpendKopecks:number;
  knownMarginKopecks:number;
  moneyAtRiskKopecks:number;
  provenLossKopecks:number;
  dataReadinessScore:number;
}
export interface ShadowMeasurementTrend {
  baseline?:ShadowMeasurementPoint;
  current:ShadowMeasurementPoint;
  delta:{portfolioRomi?:number;moneyAtRiskKopecks:number;provenLossKopecks:number;dataReadinessScore:number};
  verdict:"IMPROVED"|"WORSENED"|"MIXED"|"NO_BASELINE";
  causalClaimAllowed:false;
}
export function pointFromShadowReport(runId:string,report:ShadowProductionReport):ShadowMeasurementPoint{
 return{runId,generatedAt:report.generatedAt,portfolioRomi:report.economics.portfolioRomi,knownSpendKopecks:report.economics.knownSpendKopecks,knownMarginKopecks:report.economics.knownMarginKopecks,moneyAtRiskKopecks:report.managementSummary.moneyAtRiskKopecks,provenLossKopecks:report.managementSummary.provenLossKopecks,dataReadinessScore:report.dataReadiness.score};
}
export function compareShadowMeasurements(current:ShadowMeasurementPoint,baseline?:ShadowMeasurementPoint):ShadowMeasurementTrend{
 if(!baseline)return{current,delta:{moneyAtRiskKopecks:0,provenLossKopecks:0,dataReadinessScore:0},verdict:"NO_BASELINE",causalClaimAllowed:false};
 const portfolioRomi=current.portfolioRomi!==undefined&&baseline.portfolioRomi!==undefined?current.portfolioRomi-baseline.portfolioRomi:undefined;
 const delta={...(portfolioRomi!==undefined?{portfolioRomi}:{}),moneyAtRiskKopecks:current.moneyAtRiskKopecks-baseline.moneyAtRiskKopecks,provenLossKopecks:current.provenLossKopecks-baseline.provenLossKopecks,dataReadinessScore:current.dataReadinessScore-baseline.dataReadinessScore};
 const signals=[portfolioRomi===undefined?0:Math.sign(portfolioRomi),-Math.sign(delta.moneyAtRiskKopecks),-Math.sign(delta.provenLossKopecks),Math.sign(delta.dataReadinessScore)].filter(x=>x!==0);
 const verdict=signals.length===0?"MIXED":signals.every(x=>x>0)?"IMPROVED":signals.every(x=>x<0)?"WORSENED":"MIXED";
 return{baseline,current,delta,verdict,causalClaimAllowed:false};
}
