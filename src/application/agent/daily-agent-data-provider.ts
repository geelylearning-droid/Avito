import type { DealFinancialOutcome, LeadEvent, PlatformMetricWindow, Property } from "../../domain/model.js";
import type { PortfolioListingInput } from "./portfolio-optimizer.js";
import type { EconomicPriority } from "../decisions/economic-priority.js";

export interface DailyAgentDataset {
  items: readonly PortfolioListingInput[];
  properties: readonly Property[];
  windows: readonly PlatformMetricWindow[];
  leads: readonly LeadEvent[];
  dealFinancialOutcomes?: readonly DealFinancialOutcome[];
  economics?: readonly EconomicPriority[];
}

export interface DailyAgentDataProvider {
  loadDataset(input: { from: string; to: string; capturedAt: string }): Promise<DailyAgentDataset>;
}

export class SnapshotDailyAgentDataProvider implements DailyAgentDataProvider {
  constructor(private readonly load: (input: { from: string; to: string; capturedAt: string }) => Promise<DailyAgentDataset>) {}
  loadDataset(input: { from: string; to: string; capturedAt: string }): Promise<DailyAgentDataset> {
    return this.load(input);
  }
}
