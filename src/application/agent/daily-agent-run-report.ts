import type { WorkQueueBrief } from "./work-queue-brief.js";

export interface DailyAgentRunReport {
  generatedAt: string;
  status: "IDLE" | "ACTION_REQUIRED";
  summary: string;
  readyNow: number;
  waiting: number;
  resolved: number;
  runningExperiments: number;
  plannedExperiments: number;
  actions: WorkQueueBrief["next"];
}

export function buildDailyAgentRunReport(brief: WorkQueueBrief, generatedAt: string): DailyAgentRunReport {
  const status = brief.readyNow > 0 ? "ACTION_REQUIRED" : "IDLE";
  return {
    generatedAt, status,
    summary: status === "IDLE"
      ? "Новых действий сегодня не требуется: агент продолжает наблюдение и текущие эксперименты."
      : `Сегодня агент подготовил ${brief.readyNow} приоритетных действий.`,
    readyNow: brief.readyNow, waiting: brief.waiting, resolved: brief.resolved,
    runningExperiments: brief.runningExperiments, plannedExperiments: brief.plannedExperiments,
    actions: brief.next,
  };
}
