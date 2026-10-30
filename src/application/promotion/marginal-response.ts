import type { MoneyKopecks, UUID } from "../../domain/model.js";

export type ResponseCurveStatus = "INSUFFICIENT_DATA" | "OBSERVATIONAL_HYPOTHESIS";

export interface PromotionResponsePoint {
  listingId: UUID;
  spendKopecks: MoneyKopecks;
  impressions: number;
  observedAt: string;
  source: "AVITO";
}

export interface MarginalResponseSegment {
  fromSpendKopecks: MoneyKopecks;
  toSpendKopecks: MoneyKopecks;
  incrementalSpendKopecks: MoneyKopecks;
  incrementalImpressions: number;
  impressionsPerRuble: number;
}

export interface MarginalResponseModel {
  listingId: UUID;
  status: ResponseCurveStatus;
  segments: MarginalResponseSegment[];
  diminishingReturns: boolean;
  evidencePoints: number;
  limitations: string[];
  causalEligible: boolean;
}


function validPoint(point: PromotionResponsePoint): boolean { return Number.isSafeInteger(point.spendKopecks) && point.spendKopecks >= 0 && Number.isFinite(point.impressions) && point.impressions >= 0 && point.source === "AVITO" && !Number.isNaN(Date.parse(point.observedAt)); }

export function buildMarginalResponseModel(listingId: UUID, points: readonly PromotionResponsePoint[]): MarginalResponseModel {
  const usable = points.filter((p) => p.listingId === listingId && validPoint(p)).sort((a,b) => a.spendKopecks-b.spendKopecks || a.observedAt.localeCompare(b.observedAt));
  const deduped: PromotionResponsePoint[] = [];
  for (const point of usable) { const prev=deduped[deduped.length-1]; if(prev && prev.spendKopecks===point.spendKopecks){ if(Date.parse(point.observedAt)>=Date.parse(prev.observedAt)) deduped[deduped.length-1]=point; continue; } deduped.push(point); }
  if(deduped.length<3) return {listingId,status:"INSUFFICIENT_DATA",segments:[],diminishingReturns:false,evidencePoints:deduped.length,limitations:["At least three distinct spend levels are required.","Observational spend changes do not establish incremental causal lift."],causalEligible:false};
  const segments: MarginalResponseSegment[]=[];
  for(let i=1;i<deduped.length;i++){const from=deduped[i-1]!,to=deduped[i]!,ds=to.spendKopecks-from.spendKopecks,di=to.impressions-from.impressions;if(ds<=0||di<0)continue;segments.push({fromSpendKopecks:from.spendKopecks,toSpendKopecks:to.spendKopecks,incrementalSpendKopecks:ds,incrementalImpressions:di,impressionsPerRuble:di/(ds/100)});}
  if(segments.length<2) return {listingId,status:"INSUFFICIENT_DATA",segments,diminishingReturns:false,evidencePoints:deduped.length,limitations:["At least two valid positive spend-response segments are required.","Negative or non-increasing impression deltas are excluded."],causalEligible:false};
  let diminishing=0; for(let i=1;i<segments.length;i++) if(segments[i]!.impressionsPerRuble<segments[i-1]!.impressionsPerRuble)diminishing++;
  return {listingId,status:"OBSERVATIONAL_HYPOTHESIS",segments,diminishingReturns:diminishing===segments.length-1,evidencePoints:deduped.length,limitations:["This is observational evidence, not a causal estimate of incremental impressions.","A validated randomized dose experiment is required before any spend change is authorized."],causalEligible:false};
}


export function buildMarginalResponseModel(
  listingId: UUID,
  points: readonly PromotionResponsePoint[],
): MarginalResponseModel {
  const ordered = [...points]
    .filter((point) => point.listingId === listingId &&
      Number.isSafeInteger(point.spendKopecks) && point.spendKopecks >= 0 &&
      Number.isFinite(point.impressions) && point.impressions >= 0)
    .sort((a, b) => a.spendKopecks - b.spendKopecks || a.observedAt.localeCompare(b.observedAt));

  const unique = ordered.filter((point, index) => index === 0 || point.spendKopecks !== ordered[index - 1]!.spendKopecks);
  if (unique.length < 3) {
    return {
      listingId,
      status: "INSUFFICIENT_DATA",
      segments: [],
      diminishingReturns: false,
      evidencePoints: unique.length,
      limitations: ["Нужно минимум три независимых уровня расходов"],
      causalEligible: false,
    };
  }

  const segments: MarginalResponseSegment[] = [];
  for (let i = 1; i < unique.length; i += 1) {
    const previous = unique[i - 1]!;
    const current = unique[i]!;
    const incrementalSpendKopecks = current.spendKopecks - previous.spendKopecks;
    const incrementalImpressions = current.impressions - previous.impressions;
    if (incrementalSpendKopecks <= 0 || incrementalImpressions <= 0) {
      return {
        listingId,
        status: "INSUFFICIENT_DATA",
        segments: [],
        diminishingReturns: false,
        evidencePoints: unique.length,
        limitations: ["Кривая расходов должна иметь положительные incremental spend и impressions"],
        causalEligible: false,
      };
    }
    segments.push({
      fromSpendKopecks: previous.spendKopecks,
      toSpendKopecks: current.spendKopecks,
      incrementalSpendKopecks,
      incrementalImpressions,
      impressionsPerRuble: incrementalImpressions / (incrementalSpendKopecks / 100),
    });
  }

  return {
    listingId,
    status: "OBSERVATIONAL_HYPOTHESIS",
    segments,
    diminishingReturns: segments.slice(1).every((segment, index) =>
      segment.impressionsPerRuble < segments[index]!.impressionsPerRuble),
    evidencePoints: unique.length,
    limitations: [
      "Наблюдательная кривая не доказывает причинность",
      "Не используется как разрешение на увеличение рекламных расходов без randomized causal evidence",
    ],
    causalEligible: false,
  };
}
