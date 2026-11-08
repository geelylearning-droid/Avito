import type { ISODateTime, UUID } from "../../domain/model.js";
import type { PromotionDoseExperiment, CausalDoseResponseCurve } from "./promotion-dose-response.js";
import { forecastPromotionDoseBudget, type PromotionDoseBudgetForecast } from "./promotion-dose-budget-forecast.js";

export interface PromotionDoseLearningSnapshot {
  experimentId: UUID;
  evaluatedAt: ISODateTime;
  status: CausalDoseResponseCurve["status"];
  confidence: CausalDoseResponseCurve["confidence"];
  causalEligible: boolean;
  staleAfter?: ISODateTime;
  diminishingReturns: boolean;
  segmentCount: number;
}

export interface PromotionDoseLearningExperiment {
  experimentId: UUID;
  scopeKey?: string;
  createdAt: ISODateTime;
  measurementWindow: PromotionDoseExperiment["measurementWindow"];
  status: PromotionDoseExperiment["status"];
  listingCount: number;
  minimumListingsPerArm: number;
  armCounts: Record<"CONTROL" | "LOW" | "MEDIUM" | "HIGH", number>;
  latestEvaluation?: {
    evaluatedAt: ISODateTime;
    status: CausalDoseResponseCurve["status"];
    confidence: CausalDoseResponseCurve["confidence"];
    causalEligible: boolean;
    staleAfter?: ISODateTime;
    diminishingReturns: boolean;
    segments: CausalDoseResponseCurve["segments"];
    arms: CausalDoseResponseCurve["arms"];
    limitations: string[];
    budgetForecast: PromotionDoseBudgetForecast;
  };
  history: PromotionDoseLearningSnapshot[];
}

export interface PromotionDoseLearningReport {
  generatedAt: ISODateTime;
  experimentCount: number;
  validatedCount: number;
  rejectedCount: number;
  insufficientCount: number;
  freshCausalCurveCount: number;
  experiments: PromotionDoseLearningExperiment[];
  confirmedFindings: Array<{
    experimentId: UUID;
    scopeKey?: string;
    finding: "DIMINISHING_RETURNS" | "NO_DIMINISHING_RETURNS";
    validatedAt: ISODateTime;
    staleAfter?: ISODateTime;
    description: string;
  }>;
  globalLimitations: string[];
}

export function buildPromotionDoseLearningReport(input: {
  experiments: readonly PromotionDoseExperiment[];
  history: readonly { experimentId: UUID; evaluation: CausalDoseResponseCurve; evaluatedAt: ISODateTime }[];
  now: ISODateTime;
}): PromotionDoseLearningReport {
  const nowMs=Date.parse(input.now);
  const historyByExperiment=new Map<UUID,typeof input.history[number][]>();
  for(const row of input.history) {
    const list=historyByExperiment.get(row.experimentId)??[];
    list.push(row);
    historyByExperiment.set(row.experimentId,list);
  }
  const experiments=input.experiments.map((experiment):PromotionDoseLearningExperiment=>{
    const snapshots=(historyByExperiment.get(experiment.id)??[])
      .filter(row=>Number.isFinite(Date.parse(row.evaluatedAt)))
      .sort((a,b)=>Date.parse(a.evaluatedAt)-Date.parse(b.evaluatedAt))
      .map(row=>({
        experimentId:experiment.id,evaluatedAt:row.evaluatedAt,status:row.evaluation.status,
        confidence:row.evaluation.confidence,causalEligible:row.evaluation.causalEligible,
        staleAfter:row.evaluation.staleAfter,diminishingReturns:row.evaluation.diminishingReturns,
        segmentCount:row.evaluation.segments.length,
      }));
    const latestRow=[...(historyByExperiment.get(experiment.id)??[])]
      .sort((a,b)=>Date.parse(b.evaluatedAt)-Date.parse(a.evaluatedAt))[0];
    const curve=latestRow?.evaluation;
    const armCounts={CONTROL:0,LOW:0,MEDIUM:0,HIGH:0};
    for(const assignment of experiment.assignments)armCounts[assignment.arm]++;
    return {
      experimentId:experiment.id,scopeKey:experiment.scopeKey,createdAt:experiment.createdAt,
      measurementWindow:experiment.measurementWindow,status:experiment.status,
      listingCount:experiment.assignments.length,minimumListingsPerArm:experiment.minimumListingsPerArm,
      armCounts,
      ...(latestRow&&curve?{latestEvaluation:{
        evaluatedAt:latestRow.evaluatedAt,status:curve.status,confidence:curve.confidence,
        causalEligible:curve.causalEligible,staleAfter:curve.staleAfter,
        diminishingReturns:curve.diminishingReturns,segments:curve.segments,arms:curve.arms,
        limitations:curve.limitations,
        budgetForecast:forecastPromotionDoseBudget({curve,now:input.now}),
      }}:{}),
      history:snapshots,
    };
  }).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
  const confirmedFindings=experiments.flatMap(experiment=>{
    const evaluation=experiment.latestEvaluation;
    if(!evaluation||evaluation.status!=="VALIDATED"||!evaluation.causalEligible||
      evaluation.confidence!=="HIGH"||
      (!evaluation.staleAfter||!Number.isFinite(Date.parse(evaluation.staleAfter))||Date.parse(evaluation.staleAfter)<=nowMs))return[];
    return [{
      experimentId:experiment.experimentId,scopeKey:experiment.scopeKey,
      finding:evaluation.diminishingReturns?"DIMINISHING_RETURNS" as const:"NO_DIMINISHING_RETURNS" as const,
      validatedAt:evaluation.evaluatedAt,staleAfter:evaluation.staleAfter,
      description:evaluation.diminishingReturns
        ?"В этой сопоставимой когорте подтверждено снижение дополнительных показов на рубль между последующими ступенями бюджета."
        :"В этой сопоставимой когорте снижение дополнительных показов на рубль между последующими ступенями бюджета не подтверждено.",
    }];
  });
  return {
    generatedAt:input.now,experimentCount:experiments.length,
    validatedCount:experiments.filter(x=>x.status==="VALIDATED").length,
    rejectedCount:experiments.filter(x=>x.status==="REJECTED").length,
    insufficientCount:experiments.filter(x=>x.status==="INSUFFICIENT_DATA").length,
    freshCausalCurveCount:confirmedFindings.length,experiments,confirmedFindings,
    globalLimitations:[
      "Результаты применимы только к точному scope эксперимента; перенос на другой ЖК, сегмент или условия продвижения требует отдельного подтверждения.",
      "Исторические оценки не гарантируют текущую предельную отдачу; проверяйте дату оценки и срок актуальности кривой.",
      "Выводы об убывающей отдаче основаны на дополнительных показах на рубль. Финансовый causal gate проверяется отдельно по нижней границе дополнительной маржи.",
      "Неполные или незрелые CRM/финансовые данные не считаются нулевыми результатами.",
      "Отчёт обучает и объясняет решения, но сам по себе не разрешает изменение бюджета или покупку услуг Avito.",
    ],
  };
}
