import type { PortfolioOptimizationResult, PortfolioOptimizationItem } from "./portfolio-optimizer.js";

export type ListingWorkStatus =
  | "OBSERVING" | "ACTION_REQUIRED" | "EXPERIMENT_PLANNED"
  | "EXPERIMENT_RUNNING" | "WAITING_FOR_DATA" | "RESOLVED" | "NEXT_HYPOTHESIS" | "ANALYSIS_FAILED";

export interface ListingWorkState {
  listingId: string;
  status: ListingWorkStatus;
  experimentId?: string;
  updatedAt: string;
  note?: string;
}

export interface ExperimentProgress {
  experimentId: string;
  listingId: string;
  status: "PLANNED" | "RUNNING" | "COMPLETED" | "CANCELLED";
  verdict?: "IMPROVED" | "WORSENED" | "NO_CLEAR_CHANGE" | "INSUFFICIENT_DATA";
  evaluatedAt?: string;
}

export interface PortfolioWorkQueue {
  ready: PortfolioOptimizationItem[];
  suppressed: Array<{ item: PortfolioOptimizationItem; reason: string }>;
  states: ListingWorkState[];
}

export function reconcilePortfolioWork(input: {
  optimization: PortfolioOptimizationResult;
  previousStates?: readonly ListingWorkState[];
  experiments?: readonly ExperimentProgress[];
  now: string;
}): PortfolioWorkQueue {
  const previous = new Map((input.previousStates ?? []).map((s) => [s.listingId, s]));
  const experiments = new Map((input.experiments ?? []).map((e) => [e.listingId, e]));
  const suppressed: PortfolioWorkQueue["suppressed"] = [];
  const ready: PortfolioOptimizationItem[] = [];
  const states: ListingWorkState[] = [];
  const nowMs = Date.parse(input.now);
  const observationWindowClosed = (experiment: ExperimentProgress): boolean => {
    if (!experiment.evaluatedAt || !Number.isFinite(nowMs)) return false;
    const evaluatedMs = Date.parse(experiment.evaluatedAt);
    return Number.isFinite(evaluatedMs) && nowMs - evaluatedMs >= 3 * 86400000;
  };

  for (const item of [...input.optimization.queue, ...input.optimization.observing]) {
    const active = experiments.get(item.listingId);
    const old = previous.get(item.listingId);
    if (!active && old && (old.status === "EXPERIMENT_PLANNED" || old.status === "EXPERIMENT_RUNNING")) {
      states.push({
        listingId: item.listingId,
        status: old.status,
        ...(old.experimentId ? { experimentId: old.experimentId } : {}),
        updatedAt: input.now,
        ...(old.note ? { note: old.note } : {}),
      });
      suppressed.push({
        item,
        reason: "Для объявления уже сохранен план эксперимента; сначала завершите или отклоните его, прежде чем создавать новый.",
      });
      continue;
    }
    if (active?.status === "PLANNED" || active?.status === "RUNNING") {
      const status: ListingWorkStatus = active.status === "PLANNED" ? "EXPERIMENT_PLANNED" : "EXPERIMENT_RUNNING";
      states.push({ listingId: item.listingId, status, experimentId: active.experimentId, updatedAt: input.now });
      suppressed.push({ item, reason: "Для объявления уже есть активный эксперимент; новую гипотезу пока не создаем." });
      continue;
    }
    if (active?.status === "COMPLETED") {
      if (active.verdict === "IMPROVED" && !observationWindowClosed(active)) {
        states.push({ listingId: item.listingId, status: "RESOLVED", experimentId: active.experimentId, updatedAt: input.now, note: "Эксперимент улучшил целевую метрику." });
        suppressed.push({ item, reason: "Последний эксперимент улучшил метрику; сначала наблюдаем устойчивость результата." });
        continue;
      }
      if ((active.verdict === "INSUFFICIENT_DATA" || active.verdict === "NO_CLEAR_CHANGE") && !observationWindowClosed(active)) {
        states.push({ listingId: item.listingId, status: "WAITING_FOR_DATA", experimentId: active.experimentId, updatedAt: input.now });
        suppressed.push({ item, reason: "Результат эксперимента пока не дает основания запускать следующую мутацию." });
        continue;
      }
      if (active.verdict === "WORSENED") {
        states.push({ listingId: item.listingId, status: "NEXT_HYPOTHESIS", experimentId: active.experimentId, updatedAt: input.now });
        if (item.result.decision) {
          ready.push(item);
        } else {
          suppressed.push({ item, reason: "Эксперимент ухудшил метрику, но текущий анализ не сформировал новую подтвержденную гипотезу; сначала продолжаем наблюдение." });
        }
        continue;
      }
    }
    if (!item.result.decision) {
      states.push({ listingId: item.listingId, status: "OBSERVING", updatedAt: input.now });
      continue;
    }
    const status: ListingWorkStatus = item.result.experiment || item.result.coverExperiment ? "EXPERIMENT_PLANNED" : "ACTION_REQUIRED";
    const experimentId = item.result.experiment?.plan.id ?? item.result.coverExperiment?.plan.id ?? old?.experimentId;
    states.push({ listingId: item.listingId, status, ...(experimentId ? { experimentId } : {}), updatedAt: input.now });
    ready.push(item);
  }

  for (const failure of input.optimization.failures) {
    const old = previous.get(failure.listingId);
    states.push({
      listingId: failure.listingId,
      status: "ANALYSIS_FAILED",
      ...(old?.experimentId ? { experimentId: old.experimentId } : {}),
      updatedAt: input.now,
      note: failure.reason,
    });
  }

  return { ready, suppressed, states };
}
