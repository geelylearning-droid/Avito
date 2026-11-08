import assert from "node:assert/strict";
import test from "node:test";
import { PostgresLearningStore } from "../src/infrastructure/db/postgres-learning-store.js";

test("experiment persistence updates lifecycle state instead of freezing PLANNED", async () => {
  const calls: Array<{sql:string; values:unknown[]}> = [];
  const pool:any = {
    async query(sql:string, values:unknown[]) {
      calls.push({sql,values});
      return {rows:[],rowCount:0};
    },
  };
  const store = new PostgresLearningStore(pool);
  await store.saveExperiment({
    id:"e1",decisionId:"d1",listingId:"l1",hypothesisKey:"h1",
    status:"COMPLETED",changedFactor:"COVER",controlNotes:{verified:true},
  });
  assert.match(calls[0]!.sql,/ON CONFLICT \(id\) DO UPDATE SET/);
  assert.match(calls[0]!.sql,/status=EXCLUDED\.status/);
  assert.match(calls[0]!.sql,/baseline_from=experiments\.baseline_from/);
  assert.doesNotMatch(calls[0]!.sql,/primary_metric=EXCLUDED\.primary_metric/);
  assert.match(calls[0]!.sql,/experiments\.status='RUNNING' AND EXCLUDED\.status IN \('COMPLETED','CANCELLED'\)/);
  assert.equal(calls[0]!.values[4],"COMPLETED");
});

test("promotion knowledge persistence stores experiment observations and validated patterns", async () => {
  const calls: Array<{sql:string; values:unknown[]}> = [];
  const pool:any = {
    async query(sql:string, values:unknown[]) {
      calls.push({sql,values});
      if (sql.includes("FROM promotion_experiments")) {
        return { rows: [{ id:"e1", action_plan_id:"a1", decision_id:"d1", treatment_listing_ids:["l1"], control_listing_ids:["l2"], scope_key:"scope", primary_metric:"MARGIN_PER_RUBLE", expected_direction:"INCREASE", minimum_relative_lift:"0.05", measurement_starts_at:new Date("2026-10-01"), measurement_ends_at:new Date("2026-10-10"), status:"PLANNED", created_at:new Date("2026-10-01") }], rowCount:1 };
      }
      if (sql.includes("FROM promotion_patterns")) {
        return { rows: [{ id:"p1", source_experiment_id:"e1", scope_key:"scope", statement:"validated", status:"VALIDATED", effect:0.2, confidence:"HIGH", sample:{treatment:30,control:30}, observed_at:new Date("2026-10-10"), validated_at:new Date("2026-10-10"), stale_after:new Date("2026-11-10"), limitations:["causality"] }], rowCount:1 };
      }
      return { rows:[],rowCount:0 };
    },
  };
  const store = new PostgresLearningStore(pool);
  await store.savePromotionExperiment({
    id:"e1", actionPlanId:"a1", decisionId:"d1",
    treatmentListingIds:["l1"], controlListingIds:["l2"], scopeKey:"scope",
    primaryMetric:"MARGIN_PER_RUBLE", expectedEffect:{direction:"INCREASE",minimumRelativeLift:0.05},
    measurementWindow:{startsAt:"2026-10-01T00:00:00Z",endsAt:"2026-10-10T00:00:00Z"},
    status:"PLANNED",createdAt:"2026-10-01T00:00:00Z",
  });
  await store.savePromotionObservation("e1", {
    listingId:"l1",group:"TREATMENT",spendKopecks:1000,marginKopecks:1500,observedAt:"2026-10-02T00:00:00Z",
  });
  const experiment = await store.getPromotionExperiment("e1");
  assert.equal(experiment?.scopeKey,"scope");
  assert.equal(experiment?.treatmentListingIds[0],"l1");
  await store.savePromotionPattern({
    id:"p1",sourceExperimentId:"e1",scopeKey:"scope",statement:"validated",status:"VALIDATED",
    causalEligible:true,
    effect:0.2,confidence:"HIGH",sample:{treatment:30,control:30},observedAt:"2026-10-10T00:00:00Z",
    validatedAt:"2026-10-10T00:00:00Z",staleAfter:"2026-11-10T00:00:00Z",limitations:["causality"],
  });
  const patterns = await store.listValidatedPromotionPatterns("2026-10-30T00:00:00Z");
  assert.equal(patterns.length,1);
  assert.equal(patterns[0]?.id,"p1");
  assert.match(calls.find((call) => call.sql.includes("promotion_experiments"))!.sql,/promotion_experiments.status NOT IN/);
});


test("dose activation shifts measurement window to confirmed treatment time", async () => {
  const calls:Array<{sql:string;values:unknown[]}>=[]; const pool:any={async query(sql:string,values:unknown[]){calls.push({sql,values});return {rows:[{id:"e1"}],rowCount:1};}};
  const store=new PostgresLearningStore(pool);
  assert.equal(await store.markPromotionDoseExperimentRunning("e1","2026-10-30T10:00:00Z"),true);
  const call=calls[0]!;
  assert.match(call.sql,/measurement_starts_at=\$2/);
  assert.match(call.sql,/measurement_ends_at=measurement_ends_at \+ \(\$2::timestamptz - measurement_starts_at\)/);
  assert.match(call.sql,/status='PLANNED'/);
  assert.deepEqual(call.values,["e1","2026-10-30T10:00:00Z"]);
});


test("dose evaluations are retained as append-only history alongside the latest snapshot", async () => {
  const calls:Array<{sql:string;values:unknown[]}>=[];
  const pool:any={
    async query(sql:string,values:unknown[]=[]){
      calls.push({sql,values});
      if(sql.includes("FROM promotion_dose_evaluation_history"))return {rows:[{
        experiment_id:"e1",curve:{experimentId:"e1",status:"VALIDATED",confidence:"HIGH",segments:[],arms:{},diminishingReturns:true,causalEligible:true,limitations:[]},
        evaluated_at:new Date("2026-11-08T12:00:00Z"),
      }],rowCount:1};
      return {rows:[],rowCount:1};
    },
  };
  const store=new PostgresLearningStore(pool);
  const evaluation:any={experimentId:"e1",status:"VALIDATED",confidence:"HIGH",segments:[],arms:{},
    diminishingReturns:true,causalEligible:true,limitations:[]};
  await store.savePromotionDoseEvaluation("e1",evaluation,"2026-11-08T12:00:00Z");
  assert.match(calls[0]!.sql,/INSERT INTO promotion_dose_evaluations/);
  assert.match(calls[0]!.sql,/INSERT INTO promotion_dose_evaluation_history/);
  assert.match(calls[0]!.sql,/ON CONFLICT \(experiment_id,evaluated_at\) DO NOTHING/);
  const history=await store.listPromotionDoseEvaluationHistory();
  assert.equal(history.length,1);
  assert.equal(history[0]?.experimentId,"e1");
  assert.equal(history[0]?.evaluation.causalEligible,true);
  assert.equal(history[0]?.evaluatedAt,"2026-11-08T12:00:00.000Z");
});
