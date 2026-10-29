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
