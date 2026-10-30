import { randomUUID } from "node:crypto";
import type { DealFinancialOutcome, Decision, ISODateTime, PlatformMetricWindow, UUID } from "../../domain/model.js";
import type { DailyAgentDataset } from "../agent/daily-agent-data-provider.js";
import type { LearningStore } from "../../infrastructure/db/learning-contracts.js";
import { buildPromotionDoseExperiment, type PromotionDoseExperiment, type PromotionDoseObservation } from "./promotion-dose-response.js";
import { doseTargets, findPromotionDoseCohorts } from "./promotion-dose-planner.js";
import { attributeDealFinancialOutcomes } from "../analytics/deal-financial-attribution.js";

export interface PromotionDoseOrchestrationPolicy {
  minimumListingsPerArm: number;
  incrementalSpendKopecks: number;
  measurementDays: number;
}

function addDays(now: ISODateTime, days: number): ISODateTime {
  return new Date(Date.parse(now) + days * 86_400_000).toISOString();
}

function decisionForDose(experiment: PromotionDoseExperiment, createdAt: ISODateTime): Decision {
  return {
    id: experiment.decisionId,
    problem: "Promotion dose-response evidence",
    evidence: [{
      kind: "PROMOTION_DOSE_EXPERIMENT",
      reference: experiment.id,
      observedAt: createdAt,
      value: {
        scopeKey: experiment.scopeKey,
        listingCount: experiment.assignments.length,
        targetSpendsKopecks: Object.fromEntries(
          experiment.assignments.map((assignment) => [assignment.arm, assignment.targetSpendKopecks]),
        ),
      },
    }],
    hypothesis: "A randomized promotion dose curve can identify incremental impressions per additional ruble without transferring observational correlation into budget decisions",
    recommendedAction: {
      action: "RUN_RANDOMIZED_PROMOTION_DOSE_EXPERIMENT",
      scopeKey: experiment.scopeKey,
      status: "PLANNED",
      executionBlockedUntilVerifiedMutationContract: true,
    },
    expectedEffect: { metric: "INCREMENTAL_IMPRESSIONS_PER_RUBLE", direction: "INCREASE" },
    confidence: 0,
    risk: "HIGH",
    autonomyLevel: "L1",
    measurementPlan: {
      windowHours: (Date.parse(experiment.measurementWindow.endsAt) - Date.parse(experiment.measurementWindow.startsAt)) / 3_600_000,
      independentUnit: "LISTING",
      randomizedArms: ["CONTROL", "LOW", "MEDIUM", "HIGH"],
      causalGate: "95_PERCENT_CI_POSITIVE_FOR_EACH_ADJACENT_DOSE",
    },
    rollbackCondition: { condition: "Mutation contract or assignment integrity is not verified" },
    policyVersion: "promotion-dose-v1",
    createdAt,
  };
}

export async function planPromotionDoseExperiments(input: {
  store: LearningStore;
  dataset: DailyAgentDataset;
  now: ISODateTime;
  policy: PromotionDoseOrchestrationPolicy;
}): Promise<PromotionDoseExperiment[]> {
  const cohorts = findPromotionDoseCohorts(input.dataset, input.policy);
  const created: PromotionDoseExperiment[] = [];
  const targets = doseTargets(input.policy.incrementalSpendKopecks);

  for (const cohort of cohorts) {
    const existing = await input.store.listPromotionDoseExperiments(cohort.scopeKey);
    if (existing.some((experiment) => {
      if (["PLANNED", "RUNNING", "INSUFFICIENT_DATA"].includes(experiment.status)) {
        return Date.parse(experiment.measurementWindow.endsAt) > Date.parse(input.now);
      }
      return experiment.status === "VALIDATED" && Date.parse(experiment.measurementWindow.endsAt) <= Date.parse(input.now)
        && Date.parse(experiment.measurementWindow.endsAt) + 30 * 86_400_000 > Date.parse(input.now);
    })) continue;

    const experiment = buildPromotionDoseExperiment({
      decisionId: randomUUID(),
      listingIds: cohort.listingIds,
      targetSpendsKopecks: targets,
      startsAt: input.now,
      endsAt: addDays(input.now, input.policy.measurementDays),
      createdAt: input.now,
      scopeKey: cohort.scopeKey,
      minimumListingsPerArm: input.policy.minimumListingsPerArm,
    });
    await input.store.saveDecision(decisionForDose(experiment, input.now));
    await input.store.savePromotionDoseExperiment(experiment);
    created.push(experiment);
  }
  return created;
}

function aggregateWindow(windows: readonly PlatformMetricWindow[], financialOutcomes: readonly DealFinancialOutcome[], listingId: UUID, from: ISODateTime, to: ISODateTime) {
  const relevant = windows.filter((window) =>
    window.listingId === listingId &&
    window.from >= from &&
    window.to <= to,
  );
  const avito = relevant.filter((w) => w.source === "avito").sort((a, b) => a.from.localeCompare(b.from));
  const hasGap = avito.length === 0 || avito[0]!.from > from ||
    avito.some((window, index) => index > 0 && window.from > avito[index - 1]!.to) ||
    avito.reduce((latest, window) => window.to > latest ? window.to : latest, avito[0]!.to) < to;
  const sumComplete = (values: Array<number | undefined>) =>
    values.length > 0 && values.every((value): value is number => value !== undefined)
      ? values.reduce((a, b) => a + b, 0)
      : undefined;
  return {
    impressions: hasGap ? undefined : sumComplete(avito.map((w) => w.impressions)),
    spendKopecks: hasGap ? undefined : sumComplete(avito.map((w) => w.spendKopecks)),
    marginKopecks: sumComplete(financialOutcomes.filter((outcome) => outcome.listingId === listingId && outcome.occurredAt >= from && outcome.occurredAt < to).map((outcome) => outcome.marginKopecks)),
  };
}

export async function collectRunningPromotionDoseEvidence(input: {
  store: LearningStore;
  dataset: DailyAgentDataset;
  now: ISODateTime;
}): Promise<Array<{ experimentId: UUID; observations: number; status: string }>> {
  const running = await input.store.listPromotionDoseExperiments(undefined, ["RUNNING"]);
  const financialAttribution = attributeDealFinancialOutcomes({
    outcomes: input.dataset.dealFinancialOutcomes ?? [],
    activeListingIdsByProperty: input.dataset.activeListingIdsByProperty,
  });
  const result: Array<{ experimentId: UUID; observations: number; status: string }> = [];

  for (const experiment of running) {
    const observedAt = input.now < experiment.measurementWindow.endsAt ? input.now : experiment.measurementWindow.endsAt;
    let observations = 0;
    for (const assignment of experiment.assignments) {
      const metrics = aggregateWindow(
        input.dataset.windows,
        financialAttribution.attributed.map((row) => row.outcome),
        assignment.listingId,
        experiment.measurementWindow.startsAt,
        observedAt,
      );
      if (metrics.impressions === undefined || metrics.spendKopecks === undefined) continue;
      const dealCount = new Set(
        input.dataset.leads
          .filter((event) =>
            event.listingId === assignment.listingId &&
            event.stage === "DEAL" &&
            event.occurredAt >= experiment.measurementWindow.startsAt &&
            event.occurredAt < observedAt,
          )
          .map((event) => event.personKey),
      ).size;
      const directFinancialDealCount = financialAttribution.attributed.filter((row) =>
        row.outcome.listingId === assignment.listingId &&
        row.outcome.occurredAt >= experiment.measurementWindow.startsAt &&
        row.outcome.occurredAt < observedAt,
      ).length;
      if (dealCount !== directFinancialDealCount) continue;
      const observation: PromotionDoseObservation = {
        listingId: assignment.listingId,
        arm: assignment.arm,
        spendKopecks: metrics.spendKopecks,
        impressions: metrics.impressions,
        marginKopecks: metrics.marginKopecks ?? 0,
        observedAt,
      };
      await input.store.savePromotionDoseObservation(experiment.id, observation);
      observations += 1;
    }
    const evaluation = await import("./promotion-dose-learning-cycle.js").then((module) =>
      module.evaluateAndPersistPromotionDoseExperiment({
        store: input.store,
        experimentId: experiment.id,
        now: input.now,
      }),
    );
    result.push({ experimentId: experiment.id, observations, status: evaluation.status });
  }

  return result;
}


export async function reconcilePromotionDoseActivationState(input:{
  store:LearningStore;
  executionResults:Readonly<Record<UUID,"SUCCEEDED"|"FAILED"|"CANCELLED"|"UNCERTAIN"|"IN_PROGRESS"|undefined>>;
}):Promise<Array<{experimentId:UUID;status:PromotionDoseExperiment["status"]}>>{
  const planned=await input.store.listPromotionDoseExperiments(undefined,["PLANNED"]);
  const changed:Array<{experimentId:UUID;status:PromotionDoseExperiment["status"]}>=[];
  for(const experiment of planned){
    const result=input.executionResults[experiment.id];
    if(result!=="SUCCEEDED") continue;
    const running:PromotionDoseExperiment={...experiment,status:"RUNNING"};
    await input.store.savePromotionDoseExperiment(running);
    const activated=true;
    if(activated) changed.push({experimentId:experiment.id,status:"RUNNING"});
  }
  return changed;
}

export async function activatePromotionDoseExperimentAfterExecution(input: {
  store: LearningStore;
  experimentId: UUID;
  execution: { result: "SUCCEEDED" | "FAILED" | "CANCELLED" | "UNCERTAIN" | "IN_PROGRESS"; reconciledAt?: ISODateTime; completedAt?: ISODateTime };
  now: ISODateTime;
}): Promise<boolean> {
  if (input.execution.result !== "SUCCEEDED") return false;
  const confirmedAt=input.execution.reconciledAt ?? input.execution.completedAt;
  if (!confirmedAt || !Number.isFinite(Date.parse(confirmedAt))) return false;
  if (Date.parse(confirmedAt) > Date.parse(input.now)) return false;
  const experiment=await input.store.getPromotionDoseExperiment(input.experimentId);
  if (!experiment || experiment.status !== "PLANNED") return false;
  if (Date.parse(confirmedAt) < Date.parse(experiment.measurementWindow.startsAt) ||
      Date.parse(confirmedAt) >= Date.parse(experiment.measurementWindow.endsAt)) return false;
  await input.store.savePromotionDoseExperiment({...experiment,status:"RUNNING"});
  return true;
}
