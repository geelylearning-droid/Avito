import { randomUUID } from "node:crypto";
import type { DealFinancialOutcome, Decision, ISODateTime, PlatformMetricWindow, UUID } from "../../domain/model.js";
import type { DailyAgentDataset } from "../agent/daily-agent-data-provider.js";
import type { LearningStore } from "../../infrastructure/db/learning-contracts.js";
import { buildPromotionDoseExperiment, PROMOTION_DOSE_FINANCIAL_MATURATION_DAYS, PROMOTION_DOSE_RETRY_GRACE_DAYS, type PromotionDoseExperiment, type PromotionDoseObservation } from "./promotion-dose-response.js";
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
      causalGate: "FAMILYWISE_ADJUSTED_INCREMENTAL_MARGIN_LOWER_BOUND_EXCEEDS_INCREMENTAL_SPEND_AFTER_90_DAY_MATURATION",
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
      if (experiment.status === "PLANNED") return Date.parse(experiment.measurementWindow.endsAt) > Date.parse(input.now);
      if (["RUNNING", "INSUFFICIENT_DATA"].includes(experiment.status)) {
        return Date.parse(addDays(experiment.measurementWindow.endsAt, PROMOTION_DOSE_FINANCIAL_MATURATION_DAYS)) > Date.parse(input.now);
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
  const fromMs = Date.parse(from);
  const toMs = Date.parse(to);
  const relevant = windows.map((window) => ({
    window, windowFromMs: Date.parse(window.from), windowToMs: Date.parse(window.to),
  })).filter((item) => item.window.listingId === listingId
    && Number.isFinite(item.windowFromMs) && Number.isFinite(item.windowToMs)
    && item.windowFromMs >= fromMs && item.windowToMs <= toMs);
  const avito = relevant.filter((item) => item.window.source === "avito")
    .sort((a, b) => a.windowFromMs - b.windowFromMs || a.windowToMs - b.windowToMs);
  const hasGap = !Number.isFinite(fromMs) || !Number.isFinite(toMs) || fromMs >= toMs
    || avito.length === 0 || avito[0]!.windowFromMs > fromMs
    || avito.some((item, index) => index > 0 && item.windowFromMs > avito[index - 1]!.windowToMs)
    || avito[avito.length - 1]!.windowToMs < toMs;
  const hasOverlap = avito.some((item, index) => index > 0 && item.windowFromMs < avito[index - 1]!.windowToMs);
  const sumComplete = (values: Array<number | undefined>) =>
    values.length > 0 && values.every((value): value is number => value !== undefined)
      ? values.reduce((a, b) => a + b, 0)
      : undefined;
  return {
    impressions: hasGap || hasOverlap ? undefined : sumComplete(avito.map((item) => item.window.impressions)),
    spendKopecks: hasGap || hasOverlap ? undefined : sumComplete(avito.map((item) => item.window.spendKopecks)),
    marginKopecks: sumComplete(financialOutcomes.filter((outcome) => {
      const occurredAtMs = Date.parse(outcome.occurredAt);
      return outcome.listingId === listingId && Number.isFinite(occurredAtMs)
        && occurredAtMs >= fromMs && occurredAtMs < toMs;
    }).map((outcome) => outcome.marginKopecks)),
  };
}

export async function collectRunningPromotionDoseEvidence(input: {
  store: LearningStore;
  dataset: DailyAgentDataset;
  now: ISODateTime;
}): Promise<Array<{ experimentId: UUID; observations: number; status: string }>> {
  const candidates = await input.store.listPromotionDoseExperiments(undefined, ["RUNNING", "INSUFFICIENT_DATA"]);
  const running = candidates.filter((experiment) => experiment.status === "RUNNING" ||
    Date.parse(input.now) <= Date.parse(addDays(experiment.measurementWindow.endsAt, PROMOTION_DOSE_FINANCIAL_MATURATION_DAYS + PROMOTION_DOSE_RETRY_GRACE_DAYS)));
  const result: Array<{ experimentId: UUID; observations: number; status: string }> = [];

  for (const experiment of running) {
    const observedAt = Date.parse(input.now) < Date.parse(experiment.measurementWindow.endsAt) ? input.now : experiment.measurementWindow.endsAt;
    let observations = 0;
    const maturityEndsAt = addDays(experiment.measurementWindow.endsAt, PROMOTION_DOSE_FINANCIAL_MATURATION_DAYS);
    const financiallyMature = Date.parse(input.now) >= Date.parse(maturityEndsAt);
    for (const assignment of experiment.assignments) {
      const financialsCompleteThrough = input.dataset.crmFinancialsCompleteThrough;
      const leadsCompleteThrough = input.dataset.crmLeadsCompleteThrough;
      const requiredFinancialBoundary = financiallyMature ? maturityEndsAt : observedAt;
      const requiredLeadsBoundary = financiallyMature || Date.parse(input.now) >= Date.parse(experiment.measurementWindow.endsAt)
        ? experiment.measurementWindow.endsAt
        : observedAt;
      // A zero-margin observation is valid only when both the CRM lead feed and
      // financial feed certify completeness for the relevant exposure/maturity
      // boundaries. Otherwise absent leads could be mistaken for zero deals.
      if (!leadsCompleteThrough || !Number.isFinite(Date.parse(leadsCompleteThrough)) ||
          Date.parse(leadsCompleteThrough) < Date.parse(requiredLeadsBoundary)) continue;
      if (!financialsCompleteThrough || !Number.isFinite(Date.parse(financialsCompleteThrough)) ||
          Date.parse(financialsCompleteThrough) < Date.parse(requiredFinancialBoundary)) continue;

      const relevantOutcomes = (input.dataset.dealFinancialOutcomes ?? []).filter((outcome) =>
        Date.parse(outcome.occurredAt) >= Date.parse(experiment.measurementWindow.startsAt) &&
        Date.parse(outcome.occurredAt) <= Date.parse(maturityEndsAt) &&
        Date.parse(outcome.occurredAt) <= Date.parse(input.now),
      );
      const financialAttribution = attributeDealFinancialOutcomes({
        outcomes: relevantOutcomes,
        activeListingIdsByProperty: input.dataset.activeListingIdsByProperty,
      });
      if (financialAttribution.coverage.total !== financialAttribution.coverage.direct) continue;

      const metrics = aggregateWindow(input.dataset.windows, [], assignment.listingId,
        experiment.measurementWindow.startsAt, observedAt);
      if (metrics.impressions === undefined || metrics.spendKopecks === undefined) continue;
      if (metrics.spendKopecks !== assignment.targetSpendKopecks) continue;

      // A deal contributes only when the CRM links it to the exact source record
      // of a lead generated by this listing during the registered exposure window.
      const exposureLeads = input.dataset.leads.filter((event) =>
        event.listingId === assignment.listingId &&
        Date.parse(event.occurredAt) >= Date.parse(experiment.measurementWindow.startsAt) &&
        Date.parse(event.occurredAt) < Date.parse(experiment.measurementWindow.endsAt),
      );
      const leadBySourceId = new Map(exposureLeads.filter((event) => event.sourceRecordId)
        .map((event) => [event.sourceRecordId!, event]));
      const exposurePeople = new Set(exposureLeads.map((event) => event.personKey));
      let marginKopecks = 0;
      const financialPeople = new Set<string>();
      let attributionIncomplete = false;
      for (const row of relevantOutcomes) {
        if (!exposurePeople.has(row.personKey)) continue;
        if (!row.leadSourceRecordId) { attributionIncomplete = true; break; }
        const originatingLead = leadBySourceId.get(row.leadSourceRecordId);
        if (!originatingLead || originatingLead.personKey !== row.personKey ||
            (row.listingId !== undefined && row.listingId !== assignment.listingId) ||
            Date.parse(row.occurredAt) < Date.parse(originatingLead.occurredAt)) {
          attributionIncomplete = true;
          break;
        }
        marginKopecks += row.marginKopecks;
        if (!Number.isSafeInteger(marginKopecks)) { attributionIncomplete = true; break; }
        financialPeople.add(row.personKey);
      }
      if (attributionIncomplete) continue;
      const crmDealPeople = new Set(exposureLeads.filter((event) => event.stage === "DEAL").map((event) => event.personKey));
      if ([...crmDealPeople].some((personKey) => !financialPeople.has(personKey))) continue;

      const observation: PromotionDoseObservation = {
        listingId: assignment.listingId, arm: assignment.arm,
        spendKopecks: metrics.spendKopecks, impressions: metrics.impressions,
        marginKopecks, observedAt,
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


export async function activatePromotionDoseExperimentAfterExecution(input: {
  store: LearningStore;
  experimentId: UUID;
  execution: { result: "SUCCEEDED" | "FAILED" | "CANCELLED" | "UNCERTAIN" | "IN_PROGRESS"; reconciledAt?: ISODateTime; completedAt?: ISODateTime };
  now: ISODateTime;
}): Promise<boolean> {
  if (input.execution.result !== "SUCCEEDED") return false;
  const confirmedAt=input.execution.reconciledAt;
  if (!confirmedAt || !Number.isFinite(Date.parse(confirmedAt))) return false;
  if (!input.execution.completedAt || !Number.isFinite(Date.parse(input.execution.completedAt))) return false;
  if (Date.parse(confirmedAt) < Date.parse(input.execution.completedAt)) return false;
  if (Date.parse(confirmedAt) > Date.parse(input.now)) return false;
  const experiment=await input.store.getPromotionDoseExperiment(input.experimentId);
  if (!experiment || experiment.status !== "PLANNED") return false;
  if (Date.parse(confirmedAt) < Date.parse(experiment.measurementWindow.startsAt) ||
      Date.parse(confirmedAt) >= Date.parse(experiment.measurementWindow.endsAt)) return false;
  return input.store.markPromotionDoseExperimentRunning(input.experimentId, confirmedAt);
}
