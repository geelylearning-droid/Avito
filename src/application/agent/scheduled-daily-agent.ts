import type { CopywriterModel } from "../content/ai-copywriter.js";
import type { DailyAgentDataProvider } from "./daily-agent-data-provider.js";
import type { WorkStateStore } from "../../infrastructure/db/postgres-work-state-store.js";
import { runDailyAgentFromProvider } from "./run-daily-agent-from-provider.js";

export interface PendingMediaAnalyzer { analyzePending(limit?: number): Promise<{ analyzed:number; failed:number }>; }

export async function runScheduledDailyAgent(input: {
  provider: DailyAgentDataProvider; copywriter: CopywriterModel; workStateStore: WorkStateStore;
  now: string; lookbackDays?: number; testDays?: number; limit?: number;
  mediaAnalyzer?: PendingMediaAnalyzer; mediaAnalysisLimit?: number;
}) {
  const mediaAnalysis = input.mediaAnalyzer ? await input.mediaAnalyzer.analyzePending(input.mediaAnalysisLimit ?? 50) : undefined;
  const now = new Date(input.now);
  const day = 86400000;
  const baselineTo = now.toISOString();
  const baselineFrom = new Date(now.getTime() - (input.lookbackDays ?? 14) * day).toISOString();
  const testFrom = baselineTo;
  const testTo = new Date(now.getTime() + (input.testDays ?? 7) * day).toISOString();
  const result = await runDailyAgentFromProvider({
    provider:input.provider, copywriter:input.copywriter, workStateStore:input.workStateStore,
    now:input.now, baselineFrom, baselineTo, testFrom, testTo,
    ...(input.limit ? { limit:input.limit } : {}),
  });
  return { ...result, ...(mediaAnalysis ? { mediaAnalysis } : {}) };
}
