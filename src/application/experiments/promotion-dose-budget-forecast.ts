import type { ISODateTime, MoneyKopecks } from "../../domain/model.js";
import type { CausalDoseResponseCurve } from "./promotion-dose-response.js";

export type PromotionDoseForecastStatus = "RECOMMEND_TESTED_LEVEL" | "MAINTAIN_CURRENT" | "REDUCE_REVIEW" | "COLLECT_DATA";
export interface PromotionDoseBudgetForecast {
  status: PromotionDoseForecastStatus;
  scopeKey?: string;
  experimentId?: string;
  evaluatedAt?: ISODateTime;
  staleAfter?: ISODateTime;
  recommendedSpendKopecks: MoneyKopecks | null;
  recommendedSpendRub: number | null;
  testedMaximumSpendKopecks: MoneyKopecks | null;
  testedMaximumSpendRub: number | null;
  profitableTranches: number;
  steps: Array<{
    fromSpendKopecks: number;
    toSpendKopecks: number;
    incrementalSpendKopecks: number;
    expectedIncrementalMarginKopecks: number;
    conservativeMarginLowerBoundKopecks: number;
    conservativeMarginUpperBoundKopecks: number;
    conservativeNetMarginKopecks: number;
    impressionsPerRuble: number;
    decision: "FUNDABLE" | "NOT_PROVEN_PROFITABLE" | "ECONOMICALLY_UNATTRACTIVE";
  }>;
  reason: string;
  limitations: string[];
}

/**
 * Selects only a tested, contiguous spend tier. It never interpolates beyond
 * observed arms and stops at the first tranche whose conservative margin lower
 * bound does not exceed its incremental spend.
 */
export function forecastPromotionDoseBudget(input: {
  curve?: CausalDoseResponseCurve;
  now: ISODateTime;
  currentSpendKopecks?: MoneyKopecks;
}): PromotionDoseBudgetForecast {
  const curve=input.curve;
  const base={
    scopeKey:curve?.scopeKey,experimentId:curve?.experimentId,
    evaluatedAt:curve?.validatedAt,staleAfter:curve?.staleAfter,
    testedMaximumSpendKopecks:null,testedMaximumSpendRub:null,
    profitableTranches:0,steps:[] as PromotionDoseBudgetForecast["steps"],
    limitations:[
      "Прогноз действует только для точного scope рандомизированного эксперимента.",
      "Рекомендуется только один из реально протестированных уровней расходов; экстраполяция выше HIGH запрещена.",
      "Это рекомендация по когорте, а не доказательство индивидуального эффекта каждого объявления.",
      "Прогноз не запускает покупку продвижения и не меняет рекламный бюджет.",
    ],
  };
  const nowMs=Date.parse(input.now);
  const valid=curve?.status==="VALIDATED"&&curve.causalEligible===true&&curve.confidence==="HIGH"&&
    !!curve.scopeKey&&!!curve.validatedAt&&!!curve.staleAfter&&
    Number.isFinite(nowMs)&&Number.isFinite(Date.parse(curve.validatedAt))&&
    Number.isFinite(Date.parse(curve.staleAfter))&&Date.parse(curve.validatedAt)<=nowMs&&
    nowMs<Date.parse(curve.staleAfter);
  if(!valid)return{
    ...base,status:"COLLECT_DATA",recommendedSpendKopecks:null,recommendedSpendRub:null,
    reason:"Нет свежей причинно валидированной dose-response кривой с высокой уверенностью и сроком актуальности.",
  };
  const segments=[...curve!.segments].sort((a,b)=>a.fromSpendKopecks-b.fromSpendKopecks);
  if(segments.length!==3)return{
    ...base,status:"COLLECT_DATA",recommendedSpendKopecks:null,recommendedSpendRub:null,
    reason:"Ожидались три проверенные ступени CONTROL → LOW → MEDIUM → HIGH; неполная кривая не используется.",
  };
  let cursor=segments[0]!.fromSpendKopecks;
  if(cursor!==0)return{
    ...base,status:"COLLECT_DATA",recommendedSpendKopecks:null,recommendedSpendRub:null,
    reason:"Кривая не начинается с контрольного уровня 0 ₽.",
  };
  const steps:PromotionDoseBudgetForecast["steps"]=[];
  let recommended=0,profitableTranches=0,stopped=false;
  for(const segment of segments){
    const values=[segment.fromSpendKopecks,segment.toSpendKopecks,segment.incrementalSpendKopecks,
      segment.incrementalMarginKopecks,segment.incrementalMarginLowerBoundKopecks,
      segment.incrementalMarginUpperBoundKopecks,segment.impressionsPerRuble,segment.impressionsLowerBound];
    if(!values.every(Number.isFinite)||!Number.isSafeInteger(segment.fromSpendKopecks)||
      !Number.isSafeInteger(segment.toSpendKopecks)||!Number.isSafeInteger(segment.incrementalSpendKopecks)||
      !Number.isSafeInteger(segment.incrementalMarginKopecks)||
      !Number.isSafeInteger(segment.incrementalMarginLowerBoundKopecks)||
      !Number.isSafeInteger(segment.incrementalMarginUpperBoundKopecks)||
      segment.fromSpendKopecks!==cursor||segment.toSpendKopecks<=segment.fromSpendKopecks||
      segment.incrementalSpendKopecks!==segment.toSpendKopecks-segment.fromSpendKopecks||
      segment.incrementalMarginLowerBoundKopecks>segment.incrementalMarginUpperBoundKopecks||
      segment.impressionsLowerBound<=0){
      return{...base,status:"COLLECT_DATA",recommendedSpendKopecks:null,recommendedSpendRub:null,
        reason:"В dose-response кривой обнаружен разрыв или некорректная статистическая граница; прогноз остановлен."};
    }
    const decision=segment.incrementalMarginLowerBoundKopecks>segment.incrementalSpendKopecks
      ?"FUNDABLE" as const
      :segment.incrementalMarginUpperBoundKopecks<=segment.incrementalSpendKopecks
        ?"ECONOMICALLY_UNATTRACTIVE" as const:"NOT_PROVEN_PROFITABLE" as const;
    steps.push({
      fromSpendKopecks:segment.fromSpendKopecks,toSpendKopecks:segment.toSpendKopecks,
      incrementalSpendKopecks:segment.incrementalSpendKopecks,
      expectedIncrementalMarginKopecks:segment.incrementalMarginKopecks,
      conservativeMarginLowerBoundKopecks:segment.incrementalMarginLowerBoundKopecks,
      conservativeMarginUpperBoundKopecks:segment.incrementalMarginUpperBoundKopecks,
      conservativeNetMarginKopecks:segment.incrementalMarginLowerBoundKopecks-segment.incrementalSpendKopecks,
      impressionsPerRuble:segment.impressionsPerRuble,decision,
    });
    if(!stopped&&decision==="FUNDABLE"){
      recommended=segment.toSpendKopecks;profitableTranches++;
    }else stopped=true;
    cursor=segment.toSpendKopecks;
  }
  const current=input.currentSpendKopecks??0;
  const status:PromotionDoseForecastStatus=recommended>current?"RECOMMEND_TESTED_LEVEL":recommended<current?"REDUCE_REVIEW":"MAINTAIN_CURRENT";
  const reason=recommended>current
    ?"Нижняя граница дополнительной маржи превышает расходы на каждой последовательной ступени до рекомендуемого протестированного уровня."
    :recommended<current
      ?"Текущий расход выше последнего уровня, для которого все последовательные ступени доказали положительную предельную маржу. Сокращение требует отдельного подтверждения текущего spend и ручной проверки."
      :"Следующая ступень не доказала положительную предельную маржу после учёта неопределённости; бюджет выше текущего уровня не рекомендуется.";
  return{
    ...base,status,recommendedSpendKopecks:recommended,recommendedSpendRub:recommended/100,
    testedMaximumSpendKopecks:segments[segments.length-1]!.toSpendKopecks,
    testedMaximumSpendRub:segments[segments.length-1]!.toSpendKopecks/100,
    profitableTranches,steps,reason,
  };
}
