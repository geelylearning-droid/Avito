import type { PortfolioOptimizationResult } from "./portfolio-optimizer.js";

export interface PortfolioDailyBrief {
  headline: string;
  analyzed: number;
  actionable: number;
  queued: number;
  experimentsReady: number;
  actionsToReview: number;
  observing: number;
  topPriorities: Array<{
    rank: number;
    listingId: string;
    headline: string;
    diagnosis: string;
    action: string;
    priorityScore: number;
  }>;
}

export function buildPortfolioDailyBrief(result: PortfolioOptimizationResult): PortfolioDailyBrief {
  const experimentsReady = result.queue.filter((x) => x.card.status === "REVIEW_EXPERIMENT").length;
  const actionsToReview = result.queue.filter((x) => x.card.status === "REVIEW_ACTION").length;
  return {
    headline: result.actionable === 0
      ? "Сегодня нет объявлений с достаточно подтвержденной проблемой для изменения."
      : `Сегодня в приоритете ${result.queue.length} из ${result.actionable} объявлений, требующих внимания.`,
    analyzed: result.analyzed,
    actionable: result.actionable,
    queued: result.queue.length,
    experimentsReady,
    actionsToReview,
    observing: result.observing.length,
    topPriorities: result.queue.map((item, index) => ({
      rank: index + 1,
      listingId: item.listingId,
      headline: item.card.headline,
      diagnosis: item.card.diagnosis,
      action: item.card.recommendedAction,
      priorityScore: Number(item.priorityScore.toFixed(3)),
    })),
  };
}
