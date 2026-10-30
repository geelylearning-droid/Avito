import type { MoneyKopecks, UUID } from "../../domain/model.js";

export type ResponseCurveStatus = "INSUFFICIENT_DATA" | "OBSERVATIONAL_HYPOTHESIS" | "CAUSAL_READY";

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
