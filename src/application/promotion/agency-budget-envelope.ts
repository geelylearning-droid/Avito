export interface AgencyPromotionBudgetEnvelopeInput {
  now: string;
  dailyCapKopecks: number;
  monthlyCapKopecks: number;
  dailyExposureKopecks: number;
  monthlyExposureKopecks: number;
}

export interface AgencyPromotionBudgetEnvelope {
  dayStart: string;
  dayEnd: string;
  monthStart: string;
  dailyCapKopecks: number;
  monthlyCapKopecks: number;
  monthEnd: string;
  dailyExposureKopecks: number;
  monthlyExposureKopecks: number;
  dailyRemainingKopecks: number;
  monthlyRemainingKopecks: number;
  availableAdditionalBudgetKopecks: number;
  dailyCapReached: boolean;
  monthlyCapReached: boolean;
}

function nonNegativeSafeInteger(value:number,name:string):void {
  if(!Number.isSafeInteger(value)||value<0) throw new Error(name+" must be a non-negative safe integer");
}

export function buildAgencyPromotionBudgetEnvelope(
  input: AgencyPromotionBudgetEnvelopeInput,
): AgencyPromotionBudgetEnvelope {
  const nowMs=Date.parse(input.now);
  if(!Number.isFinite(nowMs)) throw new Error("Invalid agency promotion budget timestamp");
  nonNegativeSafeInteger(input.dailyCapKopecks,"dailyCapKopecks");
  nonNegativeSafeInteger(input.monthlyCapKopecks,"monthlyCapKopecks");
  nonNegativeSafeInteger(input.dailyExposureKopecks,"dailyExposureKopecks");
  nonNegativeSafeInteger(input.monthlyExposureKopecks,"monthlyExposureKopecks");

  const date=new Date(nowMs);
  const dayStartMs=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate());
  const dayEndMs=dayStartMs+86_400_000;
  const monthStartMs=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),1);
  const monthEndMs=Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1);
  const dailyRemainingKopecks=Math.max(0,input.dailyCapKopecks-input.dailyExposureKopecks);
  const monthlyRemainingKopecks=Math.max(0,input.monthlyCapKopecks-input.monthlyExposureKopecks);
  return {
    dayStart:new Date(dayStartMs).toISOString(),
    dayEnd:new Date(dayEndMs).toISOString(),
    monthStart:new Date(monthStartMs).toISOString(),
    monthEnd:new Date(monthEndMs).toISOString(),
    dailyCapKopecks:input.dailyCapKopecks,
    monthlyCapKopecks:input.monthlyCapKopecks,
    dailyExposureKopecks:input.dailyExposureKopecks,
    monthlyExposureKopecks:input.monthlyExposureKopecks,
    dailyRemainingKopecks,
    monthlyRemainingKopecks,
    availableAdditionalBudgetKopecks:Math.min(dailyRemainingKopecks,monthlyRemainingKopecks),
    dailyCapReached:dailyRemainingKopecks===0,
    monthlyCapReached:monthlyRemainingKopecks===0,
  };
}
