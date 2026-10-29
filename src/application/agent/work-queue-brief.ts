import type { PortfolioWorkQueue } from "./portfolio-work-state.js";

export interface WorkQueueBrief {
  readyNow: number;
  waiting: number;
  resolved: number;
  runningExperiments: number;
  plannedExperiments: number;
  next: Array<{ listingId: string; action: string; status: string }>;
}

export function buildWorkQueueBrief(queue: PortfolioWorkQueue): WorkQueueBrief {
  const count = (status: string) => queue.states.filter((s) => s.status === status).length;
  return {
    readyNow: queue.ready.length,
    waiting: count("WAITING_FOR_DATA") + count("OBSERVING"),
    resolved: count("RESOLVED"),
    runningExperiments: count("EXPERIMENT_RUNNING"),
    plannedExperiments: count("EXPERIMENT_PLANNED"),
    next: queue.ready.map((item) => ({
      listingId: item.listingId,
      action: item.card.recommendedAction,
      status: item.card.status,
    })),
  };
}
