import type { Decision } from "../../domain/model.js";
import type { FunnelSnapshot } from "../analytics/funnel.js";

export function cohortTargetRate(stage: string, cohort: FunnelSnapshot): number | undefined {
  const rate=(n:number|undefined,d:number|undefined):number|undefined => n===undefined||d===undefined||d<=0?undefined:n/d;
  if(stage==="IMPRESSION_TO_VIEW") return rate(cohort.views,cohort.impressions);
  if(stage==="VIEW_TO_CONTACT") return rate(cohort.contacts,cohort.views);
  if(stage==="CONTACT_TO_QUALIFIED") return rate(cohort.qualifiedLeads,cohort.contacts);
  if(stage==="QUALIFIED_TO_VIEWING") return rate(cohort.viewings,cohort.qualifiedLeads);
  if(stage==="VIEWING_TO_RESERVATION") return rate(cohort.reservations,cohort.viewings);
  if(stage==="RESERVATION_TO_DEAL") return rate(cohort.deals,cohort.reservations);
  return undefined;
}

export interface EconomicPriority {
  decisionId: string;
  expectedValueKopecks?: number;
  expectedIncrementalDeals?: number;
  roiOnAction?: number;
  evidenceComplete: boolean;
  causalEvidence: boolean;
  missing: string[];
}

export function estimateEconomicPriority(input: {
  decision: Decision;
  funnel: FunnelSnapshot;
  targetStageRate?: number;
  cohortFunnel?: FunnelSnapshot;
  expectedMarginPerDealKopecks?: number;
  observedMarginKopecks?: number;
  actionCostKopecks?: number;
  evidenceObservedAt?: string;
  evaluatedAt?: string;
  maxEvidenceAgeDays?: number;
  causalExpectedIncrementalDeals?: number;
}): EconomicPriority {
  const missing: string[] = [];
  if (input.causalExpectedIncrementalDeals === undefined || !Number.isFinite(input.causalExpectedIncrementalDeals) || input.causalExpectedIncrementalDeals < 0) missing.push("causalExpectedIncrementalDeals");
  if (input.evidenceObservedAt !== undefined) {
    const observedMs = Date.parse(input.evidenceObservedAt);
    const evaluatedMs = Date.parse(input.evaluatedAt ?? input.decision.createdAt);
    const maxAgeDays = input.maxEvidenceAgeDays ?? 30;
    if (!Number.isFinite(observedMs) || !Number.isFinite(evaluatedMs) ||
        !Number.isFinite(maxAgeDays) || maxAgeDays <= 0 ||
        observedMs > evaluatedMs || evaluatedMs - observedMs > maxAgeDays * 86400000) {
      missing.push("freshEconomicEvidence");
    }
  }
  const validRate = (value: number | undefined) => value !== undefined && Number.isFinite(value) && value >= 0 && value <= 1;
  const targetStageRate=input.targetStageRate ?? (input.cohortFunnel ? cohortTargetRate(String(input.decision.expectedEffect.stage ?? ""),input.cohortFunnel) : undefined);
  if (!validRate(targetStageRate)) missing.push("targetStageRate");
  const observedMarginPerDeal = input.observedMarginKopecks !== undefined && input.funnel.deals !== undefined && input.funnel.deals > 0
    ? Math.floor(input.observedMarginKopecks / input.funnel.deals) : undefined;
  const valuePerDeal = input.expectedMarginPerDealKopecks ?? observedMarginPerDeal;
  if (valuePerDeal === undefined || !Number.isSafeInteger(valuePerDeal) || valuePerDeal <= 0) missing.push("expectedMarginPerDealKopecks");
  if (input.actionCostKopecks !== undefined &&
      (!Number.isSafeInteger(input.actionCostKopecks) || input.actionCostKopecks < 0)) missing.push("actionCostKopecks");

  const stage = input.decision.expectedEffect.stage;
  let denominator: number | undefined;
  let currentNumerator: number | undefined;
  if (stage === "IMPRESSION_TO_VIEW") { denominator=input.funnel.impressions; currentNumerator=input.funnel.views; }
  else if (stage === "VIEW_TO_CONTACT") { denominator=input.funnel.views; currentNumerator=input.funnel.contacts; }
  else if (stage === "CONTACT_TO_QUALIFIED") { denominator=input.funnel.contacts; currentNumerator=input.funnel.qualifiedLeads; }
  else if (stage === "QUALIFIED_TO_VIEWING") { denominator=input.funnel.qualifiedLeads; currentNumerator=input.funnel.viewings; }
  else if (stage === "VIEWING_TO_RESERVATION") { denominator=input.funnel.viewings; currentNumerator=input.funnel.reservations; }
  else if (stage === "RESERVATION_TO_DEAL") { denominator=input.funnel.reservations; currentNumerator=input.funnel.deals; }
  else missing.push("supportedStage");

  if (denominator === undefined || denominator <= 0) missing.push("stageDenominator");
  if (currentNumerator === undefined) missing.push("stageNumerator");
  if (missing.length) return {decisionId:input.decision.id,evidenceComplete:false,causalEvidence:false,missing};

  if (!Number.isFinite(currentNumerator!) || currentNumerator! < 0 || currentNumerator! > denominator!) {
    return {decisionId:input.decision.id,evidenceComplete:false,causalEvidence:false,missing:["stageNumerator"]};
  }
  const currentRate = currentNumerator! / denominator!;
  const stageGain = Math.max(0, targetStageRate! - currentRate);
  let downstreamRate = 1;
  const chain: Array<[number|undefined,number|undefined]> = [
    [input.funnel.contacts,input.funnel.views],
    [input.funnel.qualifiedLeads,input.funnel.contacts],
    [input.funnel.viewings,input.funnel.qualifiedLeads],
    [input.funnel.reservations,input.funnel.viewings],
    [input.funnel.deals,input.funnel.reservations],
  ];
  const start = stage === "IMPRESSION_TO_VIEW" ? 0 : stage === "VIEW_TO_CONTACT" ? 1 :
    stage === "CONTACT_TO_QUALIFIED" ? 2 : stage === "QUALIFIED_TO_VIEWING" ? 3 :
    stage === "VIEWING_TO_RESERVATION" ? 4 : 5;
  for (let i=start;i<chain.length;i++) {
    const [n,d]=chain[i]!;
    if (n === undefined || d === undefined || d <= 0) {
      return {decisionId:input.decision.id,evidenceComplete:false,causalEvidence:false,missing:["downstreamConversion"]};
    }
    if (!Number.isFinite(n) || !Number.isFinite(d) || n < 0 || n > d) {
      return {decisionId:input.decision.id,evidenceComplete:false,causalEvidence:false,missing:["downstreamConversion"]};
    }
    downstreamRate *= n/d;
  }
  const observationalProjectedDeals = denominator! * stageGain * downstreamRate;
  if (!Number.isFinite(observationalProjectedDeals)) return {decisionId:input.decision.id,evidenceComplete:false,causalEvidence:false,missing:["observationalProjection"]};
  const expectedIncrementalDeals = input.causalExpectedIncrementalDeals!;
  const rawExpectedValue = expectedIncrementalDeals * valuePerDeal!;
  if (!Number.isFinite(rawExpectedValue) || rawExpectedValue < 0 || rawExpectedValue > Number.MAX_SAFE_INTEGER) {
    return {decisionId:input.decision.id,evidenceComplete:false,causalEvidence:false,missing:["expectedValue"]};
  }
  const expectedValueKopecks = Math.round(rawExpectedValue);
  const cost = input.actionCostKopecks ?? input.decision.costKopecks ?? 0;
  return {
    decisionId:input.decision.id,
    expectedValueKopecks,
    expectedIncrementalDeals,
    roiOnAction: cost > 0 ? (expectedValueKopecks-cost)/cost : undefined,
    evidenceComplete:true,
    causalEvidence:true,
    missing:[],
  };
}
