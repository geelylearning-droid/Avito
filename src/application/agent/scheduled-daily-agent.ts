import type { CopywriterModel } from "../content/ai-copywriter.js";
import type { DailyAgentDataProvider } from "./daily-agent-data-provider.js";
import type { WorkStateStore } from "../../infrastructure/db/postgres-work-state-store.js";
import { runDailyAgentFromProvider } from "./run-daily-agent-from-provider.js";
import type { ExperimentProgress } from "./portfolio-work-state.js";
import type { ExperimentLearningProvider } from "./experiment-learning-provider.js";
import type { EconomicPriority } from "../decisions/economic-priority.js";

export interface PendingMediaAnalyzer { analyzePending(limit?: number, listingIds?: readonly string[]): Promise<{ analyzed:number; failed:number }>; }

function assertPositiveInteger(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive safe integer`);
  }
}

export async function runScheduledDailyAgent(input: {
  provider: DailyAgentDataProvider; copywriter: CopywriterModel; workStateStore: WorkStateStore;
  now: string; lookbackDays?: number; testDays?: number; limit?: number; analysisLimit?: number;
  experiments?: readonly ExperimentProgress[];
  learningProvider?: ExperimentLearningProvider;
  economics?: readonly EconomicPriority[];
  mediaAnalyzer?: PendingMediaAnalyzer; mediaAnalysisLimit?: number;
}) {
  const now = new Date(input.now);
  if (!Number.isFinite(now.getTime())) {
    throw new Error("now must be a valid date-time");
  }
  const lookbackDays = input.lookbackDays ?? 14;
  const testDays = input.testDays ?? 7;
  const mediaAnalysisLimit = input.mediaAnalysisLimit ?? 50;
  assertPositiveInteger("lookbackDays", lookbackDays);
  assertPositiveInteger("testDays", testDays);
  assertPositiveInteger("mediaAnalysisLimit", mediaAnalysisLimit);
  if (input.limit !== undefined) assertPositiveInteger("limit", input.limit);
  if (input.analysisLimit !== undefined) assertPositiveInteger("analysisLimit", input.analysisLimit);

  const day = 86400000;
  const baselineTo = now.toISOString();
  const baselineFrom = new Date(now.getTime() - lookbackDays * day).toISOString();
  const testFrom = baselineTo;
  const testTo = new Date(now.getTime() + testDays * day).toISOString();
  if (!Number.isFinite(Date.parse(baselineFrom)) || !Number.isFinite(Date.parse(testTo))) {
    throw new Error("date window is outside the supported range");
  }

  // Load the portfolio first so paid vision calls can be restricted to listings that are
  // actually eligible for today's optimization. Active experiments do not need new media analysis.
  let mediaAnalysis: { analyzed:number; failed:number } | undefined;
  if (input.mediaAnalyzer) {
    const preview = await input.provider.loadDataset({ from:baselineFrom, to:baselineTo, capturedAt:input.now });
    const active = new Set((input.experiments ?? [])
      .filter((experiment) => experiment.status === "PLANNED" || experiment.status === "RUNNING")
      .map((experiment) => experiment.listingId));
    const relevant = preview.items
      .slice(0, input.analysisLimit ?? preview.items.length)
      .map((item) => item.listing.id)
      .filter((listingId) => !active.has(listingId));
    mediaAnalysis = await input.mediaAnalyzer.analyzePending(mediaAnalysisLimit, relevant);
  }
  const result = await runDailyAgentFromProvider({
    provider:input.provider, copywriter:input.copywriter, workStateStore:input.workStateStore,
    now:input.now, experiments:input.experiments, ...(input.learningProvider ? { learningProvider:input.learningProvider } : {}),
    ...(input.economics ? { economics:input.economics } : {}), baselineFrom, baselineTo, testFrom, testTo,
    ...(input.limit !== undefined ? { limit: input.limit } : {}),
    ...(input.analysisLimit !== undefined ? { analysisLimit: input.analysisLimit } : {}),
  });
  return { ...result, ...(mediaAnalysis ? { mediaAnalysis } : {}) };
}
