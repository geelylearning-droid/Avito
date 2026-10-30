import assert from "node:assert/strict";
import test from "node:test";
import type { ActionPlan } from "../src/domain/model.js";
import { AvitoMutationExecutor } from "../src/integrations/avito/mutation-executor.js";

const config = {
  baseUrl:"https://api.avito.ru",
  clientId:"client",
  clientSecret:"secret",
  timeoutMs:1000,
  statsMinIntervalMs:0,
} as const;

const plan: ActionPlan = {
  id:"plan-1", decisionId:"decision-1", actionType:"AVITO_UPDATE_PRICE",
  target:{itemId:"123"}, payload:{price:10000000}, payloadHash:"hash",
  preconditions:{}, idempotencyKey:"idem-1", requiresApproval:false,
  expiresAt:"2026-10-30T12:00:00.000Z", createdAt:"2026-10-30T11:00:00.000Z",
};

test("mutation executor fails closed while registry operation is not executable", async()=>{
  const executor = new AvitoMutationExecutor({config, fetchImpl:async()=>{throw new Error("must not be called");}});
  await assert.rejects(() => executor.execute(plan), /not executable/);
});

test("unsupported mutation action fails closed", async()=>{
  const executor = new AvitoMutationExecutor({config, fetchImpl:async()=>{throw new Error("must not be called");}});
  await assert.rejects(() => executor.execute({...plan,actionType:"AVITO_PUBLISH_LISTING"}), /Unsupported Avito mutation action/);
});


test("verified CPX action types are registry-bound but remain fail-closed until explicitly enabled", async()=>{
  const executor = new AvitoMutationExecutor({config, fetchImpl:async()=>{throw new Error("must not be called");}});
  for (const actionType of ["CPX_SET_MANUAL","CPX_SET_AUTO","CPX_REMOVE"] as const) {
    await assert.rejects(() => executor.execute({...plan,actionType}), /not executable/);
  }
});
