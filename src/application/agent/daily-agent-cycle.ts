import type { CopywriterModel } from "../content/ai-copywriter.js";
import type { Property } from "../../domain/model.js";
import { optimizePortfolio, type PortfolioListingInput } from "./portfolio-optimizer.js";
import { reconcilePortfolioWork, type ExperimentProgress } from "./portfolio-work-state.js";
import { buildWorkQueueBrief } from "./work-queue-brief.js";
import type { WorkStateStore } from "../../infrastructure/db/postgres-work-state-store.js";
import type { ExperimentLearningProvider } from "./experiment-learning-provider.js";
import type { EconomicSnapshot } from "../analytics/economic-snapshot.js";
import { buildShadowProductionReport } from "./shadow-production-report.js";
import { buildListingConversionObservation, compareConversionFeatures } from "../content/listing-conversion-intelligence.js";

export async function runDailyAgentCycle(input: {
  items: readonly PortfolioListingInput[];
  properties: readonly Property[]; windows: readonly any[]; leads: readonly any[];
  copywriter: CopywriterModel; workStateStore: WorkStateStore; learningProvider?: ExperimentLearningProvider;
  experiments?: readonly ExperimentProgress[]; economicSnapshot?: EconomicSnapshot; now: string;
  baselineFrom: string; baselineTo: string; testFrom: string; testTo: string; limit?: number; analysisLimit?: number;
}) {
  const activeExperimentListingIds = new Set(
    (input.experiments ?? [])
      .filter((experiment) => experiment.status === "PLANNED" || experiment.status === "RUNNING")
      .map((experiment) => experiment.listingId),
  );
  const optimization = await optimizePortfolio({
    items: input.items, properties: input.properties, windows: input.windows, leads: input.leads,
    copywriter: input.copywriter, createdAt: input.now, baselineFrom: input.baselineFrom,
    baselineTo: input.baselineTo, testFrom: input.testFrom, testTo: input.testTo,
    blockedExperimentListingIds: activeExperimentListingIds,
    ...(input.learningProvider ? { learningProvider: input.learningProvider } : {}),
    ...(input.economicSnapshot ? { economicSnapshot: input.economicSnapshot } : {}),
    ...(input.limit !== undefined ? { limit: input.limit } : {}),
    ...(input.analysisLimit !== undefined ? { analysisLimit: input.analysisLimit } : {}),
  });
  const previousStates = await input.workStateStore.getListingWorkStates(input.items.map((x) => x.listing.id));
  const work = reconcilePortfolioWork({ optimization, previousStates, experiments: input.experiments, now: input.now });
  await input.workStateStore.saveListingWorkStates(work.states);
  const brief=buildWorkQueueBrief(work);
  const conversionObservations=input.items.map((item) => buildListingConversionObservation({
    listingId:item.listing.id,
    content:item.currentContent,
    property:input.properties.find((property)=>property.id===item.listing.propertyId),
    facts:item.facts,
    ...(item.media ? { media:item.media } : {}),
    leads:input.leads,
    windows:input.windows,
    capturedAt:input.now,
  }));
  const conversionSignals=compareConversionFeatures(conversionObservations);
  const shadowReport=input.economicSnapshot ? buildShadowProductionReport({optimization,economicSnapshot:input.economicSnapshot,generatedAt:input.now}) : undefined;
  return { optimization, work, brief, conversionObservations, conversionSignals, ...(shadowReport ? {shadowReport} : {}) };
}
