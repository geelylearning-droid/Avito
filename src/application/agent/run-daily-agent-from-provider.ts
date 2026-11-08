import type { CopywriterModel } from "../content/ai-copywriter.js";
import type { WorkStateStore } from "../../infrastructure/db/postgres-work-state-store.js";
import type { DailyAgentDataProvider } from "./daily-agent-data-provider.js";
import type { ExperimentProgress } from "./portfolio-work-state.js";
import { runDailyAgentCycle } from "./daily-agent-cycle.js";
import type { ExperimentLearningProvider } from "./experiment-learning-provider.js";
import { buildEconomicSnapshot } from "../analytics/economic-snapshot.js";
import { assessProductionReadiness } from "./production-readiness.js";
import { buildDataReconciliationReport } from "../analytics/data-reconciliation.js";
import type { AvitoStatsSyncRun } from "../ingestion/avito-stats-sync-health.js";

export async function runDailyAgentFromProvider(input: {
  provider: DailyAgentDataProvider; copywriter: CopywriterModel; workStateStore: WorkStateStore; learningProvider?: ExperimentLearningProvider;
  experiments?: readonly ExperimentProgress[]; syncRuns?: readonly AvitoStatsSyncRun[]; now: string;
  baselineFrom: string; baselineTo: string; testFrom: string; testTo: string; limit?: number; analysisLimit?: number;
}) {
  const dataset = await input.provider.loadDataset({
    from: input.baselineFrom, to: input.baselineTo, capturedAt: input.now,
  });
  const economicSnapshot = buildEconomicSnapshot({
    listingIds: dataset.items.map((item) => item.listing.id),
    windows: dataset.windows,
    leads: dataset.leads,
    dealFinancialOutcomes: dataset.dealFinancialOutcomes ?? [],
    activeListingIdsByProperty: dataset.activeListingIdsByProperty,
    crmFinancialsCompleteThrough: dataset.crmFinancialsCompleteThrough,
    crmLeadsCompleteThrough: dataset.crmLeadsCompleteThrough,
    now: input.now,
  });
  const result=await runDailyAgentCycle({
    ...dataset, economicSnapshot, copywriter: input.copywriter, workStateStore: input.workStateStore,
    experiments: input.experiments, ...(input.learningProvider ? { learningProvider: input.learningProvider } : {}), now: input.now, baselineFrom: input.baselineFrom,
    baselineTo: input.baselineTo, testFrom: input.testFrom, testTo: input.testTo,
    ...(input.limit !== undefined ? { limit: input.limit } : {}),
    ...(input.analysisLimit !== undefined ? { analysisLimit: input.analysisLimit } : {}),
  });
  const dataReconciliation = buildDataReconciliationReport({ dataset, generatedAt: input.now });
  return {
    ...result,
    dataReconciliation,
    productionReadiness: assessProductionReadiness({
      dataset, capturedAt: input.now, syncRuns: input.syncRuns,
      ...(result.shadowReport ? { shadow: result.shadowReport } : {}),
    }),
  };
}
