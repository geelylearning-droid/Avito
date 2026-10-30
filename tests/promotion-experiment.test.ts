import test from "node:test";
import assert from "node:assert/strict";
import { buildPromotionExperiment, evaluatePromotionExperiment, type PromotionEconomicObservation } from "../src/application/experiments/promotion-experiment.js";

const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => prefix + "-" + i);

test("promotion experiment refuses empty groups", () => {
  assert.throws(() => buildPromotionExperiment({
    actionPlanId: "plan-1", decisionId: "decision-1", treatmentListingIds: [], controlListingIds: ["c-1"],
    startsAt: "2026-10-30T00:00:00Z", endsAt: "2026-11-06T00:00:00Z", createdAt: "2026-10-30T00:00:00Z",
  }));
});

test("promotion experiment stays insufficient until both groups have enough evidence", () => {
  const experiment = buildPromotionExperiment({
    actionPlanId: "plan-1", decisionId: "decision-1", treatmentListingIds: ids("t", 10), controlListingIds: ids("c", 10),
    startsAt: "2026-10-30T00:00:00Z", endsAt: "2026-11-06T00:00:00Z", createdAt: "2026-10-30T00:00:00Z",
  });
  const observations: PromotionEconomicObservation[] = [
    ...ids("t", 9).map((listingId) => ({ listingId, group: "TREATMENT" as const, spendKopecks: 10000, marginKopecks: 12000, observedAt: "2026-10-31T00:00:00Z" })),
    ...ids("c", 10).map((listingId) => ({ listingId, group: "CONTROL" as const, spendKopecks: 10000, marginKopecks: 10000, observedAt: "2026-10-31T00:00:00Z" })),
  ];
  const result = evaluatePromotionExperiment(experiment, observations, "2026-11-01T00:00:00Z");
  assert.equal(result.status, "INSUFFICIENT_DATA");
  assert.equal(result.confidence, "INSUFFICIENT_DATA");
});

test("validated experiment exposes actual ROMI and a validated pattern candidate", () => {
  const experiment = buildPromotionExperiment({
    actionPlanId: "plan-1", decisionId: "decision-1", treatmentListingIds: ids("t", 30), controlListingIds: ids("c", 30),
    startsAt: "2026-10-30T00:00:00Z", endsAt: "2026-11-06T00:00:00Z", createdAt: "2026-10-30T00:00:00Z",
    minimumRelativeLift: 0.05,
  });
  const observations: PromotionEconomicObservation[] = [
    ...ids("t", 30).map((listingId) => ({ listingId, group: "TREATMENT" as const, spendKopecks: 10000, marginKopecks: 12000, observedAt: "2026-11-06T00:00:00Z" })),
    ...ids("c", 30).map((listingId) => ({ listingId, group: "CONTROL" as const, spendKopecks: 10000, marginKopecks: 10000, observedAt: "2026-11-06T00:00:00Z" })),
  ];
  const result = evaluatePromotionExperiment(experiment, observations, "2026-11-06T00:00:00Z");
  assert.equal(result.status, "VALIDATED");
  assert.equal(result.confidence, "HIGH");
  assert.ok(Math.abs((result.actualTreatmentRomI ?? 0) - 0.2) < 1e-12);
  assert.equal(result.actualControlRomI, 0);
  assert.ok((result.relativeLift ?? 0) >= 0.19);
  assert.equal(result.patternCandidate?.status, "VALIDATED");
});

test("experiment aggregates repeated observations by listing and ignores observations outside the window", () => {
  const experiment = buildPromotionExperiment({
    actionPlanId: "plan-2", decisionId: "decision-2", treatmentListingIds: ids("t", 10), controlListingIds: ids("c", 10),
    startsAt: "2026-10-30T00:00:00Z", endsAt: "2026-11-06T00:00:00Z", createdAt: "2026-10-30T00:00:00Z",
  });
  const observations: PromotionEconomicObservation[] = [
    ...ids("t", 10).flatMap((listingId) => [
      { listingId, group: "TREATMENT" as const, spendKopecks: 5000, marginKopecks: 6000, observedAt: "2026-11-01T00:00:00Z" },
      { listingId, group: "TREATMENT" as const, spendKopecks: 5000, marginKopecks: 6000, observedAt: "2026-11-05T00:00:00Z" },
      { listingId, group: "TREATMENT" as const, spendKopecks: 999999, marginKopecks: 0, observedAt: "2026-11-07T00:00:00Z" },
    ]),
    ...ids("c", 10).map((listingId) => ({ listingId, group: "CONTROL" as const, spendKopecks: 10000, marginKopecks: 10000, observedAt: "2026-11-05T00:00:00Z" })),
  ];
  const result = evaluatePromotionExperiment(experiment, observations, "2026-11-06T00:00:00Z");
  assert.equal(result.sampleSize.treatment, 10);
  assert.equal(result.sampleSize.control, 10);
  assert.ok(Math.abs((result.treatmentMeanMarginPerRuble ?? 0) - 1.2) < 1e-12);
});

test("experiment rejects overlapping treatment and control groups", () => {
  const experiment = buildPromotionExperiment({
    actionPlanId: "plan-3", decisionId: "decision-3", treatmentListingIds: ["same"], controlListingIds: ["same"],
    startsAt: "2026-10-30T00:00:00Z", endsAt: "2026-11-06T00:00:00Z", createdAt: "2026-10-30T00:00:00Z",
  });
  assert.throws(() => evaluatePromotionExperiment(experiment, [], "2026-11-06T00:00:00Z"), /disjoint/);
});

test("negative margin observations remain valid evidence for loss-making promotion", () => {
  const experiment = buildPromotionExperiment({
    actionPlanId:"plan-loss", decisionId:"decision-loss",
    treatmentListingIds:ids("t",10), controlListingIds:ids("c",10),
    startsAt:"2026-10-30T00:00:00Z", endsAt:"2026-11-06T00:00:00Z", createdAt:"2026-10-30T00:00:00Z",
  });
  const observations: PromotionEconomicObservation[] = [
    ...ids("t",10).map((listingId) => ({listingId,group:"TREATMENT" as const,spendKopecks:10000,marginKopecks:-2000,observedAt:"2026-11-06T00:00:00Z"})),
    ...ids("c",10).map((listingId) => ({listingId,group:"CONTROL" as const,spendKopecks:10000,marginKopecks:-1000,observedAt:"2026-11-06T00:00:00Z"})),
  ];
  const result = evaluatePromotionExperiment(experiment, observations, "2026-11-06T00:00:00Z");
  assert.equal(result.sampleSize.treatment,10);
  assert.equal(result.sampleSize.control,10);
  assert.equal(result.actualTreatmentRomI,-1.2);
  assert.equal(result.actualControlRomI,-1.1);
});
