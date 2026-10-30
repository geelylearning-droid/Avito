import assert from "node:assert/strict";
import test from "node:test";
import { evaluateAndPersistPromotionExperiment, recordPromotionObservation, registerPromotionExperiment } from "../src/application/experiments/promotion-learning-cycle.js";
import type { LearningStore } from "../src/infrastructure/db/learning-contracts.js";

function storeFixture(): LearningStore & {
  experiments: Map<string, any>;
  observations: any[];
  evaluations: any[];
  patterns: Map<string, any>;
} {
  const store: any = {
    experiments: new Map(),
    observations: [],
    evaluations: [],
    patterns: new Map(),
    savePromotionExperiment: async (e:any) => store.experiments.set(e.id,e),
    getPromotionExperiment: async (id:string) => store.experiments.get(id),
    savePromotionObservation: async (_id:string,o:any) => store.observations.push(o),
    getPromotionObservations: async (_id:string) => store.observations,
    savePromotionEvaluation: async (e:any, evaluatedAt:string) => store.evaluations.push({e,evaluatedAt}),
    getPromotionEvaluation: async () => undefined,
    savePromotionPattern: async (p:any) => store.patterns.set(p.sourceExperimentId,p),
    getPromotionPattern: async (id:string) => store.patterns.get(id),
    listValidatedPromotionPatterns: async () => [...store.patterns.values()],
  };
  return store;
}

test("promotion learning cycle persists registration and rejects observations outside trusted arms/window", async () => {
  const store = storeFixture();
  const experiment = await registerPromotionExperiment(store, {
    actionPlanId:"a1", decisionId:"d1", treatmentListingIds:["l1"], controlListingIds:["l2"],
    scopeKey:"scope", startsAt:"2026-10-01T00:00:00Z", endsAt:"2026-10-10T00:00:00Z",
    createdAt:"2026-10-01T00:00:00Z",
  });
  await assert.rejects(
    () => recordPromotionObservation(store, experiment.id, {
      listingId:"l2",group:"TREATMENT",spendKopecks:100,marginKopecks:200,observedAt:"2026-10-05T00:00:00Z",
    }),
    /does not match/,
  );
  await assert.rejects(
    () => recordPromotionObservation(store, experiment.id, {
      listingId:"l1",group:"TREATMENT",spendKopecks:100,marginKopecks:200,observedAt:"2026-10-11T00:00:00Z",
    }),
    /outside/,
  );
  assert.equal(store.observations.length,0);
});

test("promotion learning cycle turns completed evaluation into persistent scoped pattern", async () => {
  const store = storeFixture();
  const experiment = await registerPromotionExperiment(store, {
    actionPlanId:"a1", decisionId:"d1", treatmentListingIds:["l1","l3"], controlListingIds:["l2","l4"],
    scopeKey:"scope", startsAt:"2026-10-01T00:00:00Z", endsAt:"2026-10-10T00:00:00Z",
    createdAt:"2026-10-01T00:00:00Z", minimumRelativeLift:0.05,
  });
  for (const id of ["l1","l3"]) {
    await recordPromotionObservation(store, experiment.id, {listingId:id,group:"TREATMENT",spendKopecks:100,marginKopecks:200,observedAt:"2026-10-05T00:00:00Z"});
  }
  for (const id of ["l2","l4"]) {
    await recordPromotionObservation(store, experiment.id, {listingId:id,group:"CONTROL",spendKopecks:100,marginKopecks:100,observedAt:"2026-10-05T00:00:00Z"});
  }
  const result = await evaluateAndPersistPromotionExperiment({store,experimentId:experiment.id,now:"2026-10-10T00:00:00Z"});
  assert.equal(result.evaluation.status,"INSUFFICIENT_DATA");
  assert.equal(result.pattern.scopeKey,"scope");
  assert.equal(store.evaluations.length,1);
  assert.equal(store.patterns.size,1);
});
