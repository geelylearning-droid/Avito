import assert from "node:assert/strict";
import test from "node:test";
import type { ActionPlan } from "../src/domain/model.js";
import { AvitoMutationExecutor } from "../src/integrations/avito/mutation-executor.js";
import { AVITO_OPERATIONS } from "../src/integrations/avito/operation-registry.js";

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


test("mutation reconciliation remains read-only and confirms exact remote success",async()=>{
 const now="2026-11-08T12:00:00.000Z";
 const executor=new AvitoMutationExecutor({
  config,now:()=>now,
  reconciliationResolver:{async resolve(input){assert.equal(input.actionPlanId,"plan-1");return "SUCCEEDED";}},
  fetchImpl:async()=>{throw new Error("reconciliation must not issue a mutation request");}
 });
 const previous:any={id:"execution-1",actionPlanId:"plan-1",result:"UNCERTAIN",startedAt:"2026-11-08T11:59:00.000Z"};
 const result=await executor.reconcile({...plan,actionType:"CPX_SET_MANUAL"},previous);
 assert.equal(result.result,"SUCCEEDED");
 assert.equal(result.reconciledAt,now);
 assert.equal(result.completedAt,now);
});

test("mutation reconciliation holds uncertain state when read-side evidence is inconclusive",async()=>{
 const executor=new AvitoMutationExecutor({
  config,reconciliationResolver:{async resolve(){return "UNKNOWN";}},
  fetchImpl:async()=>{throw new Error("reconciliation must not issue a mutation request");}
 });
 const previous:any={id:"execution-1",actionPlanId:"plan-1",result:"IN_PROGRESS",startedAt:"2026-11-08T11:59:00.000Z"};
 const result=await executor.reconcile({...plan,actionType:"CPX_SET_MANUAL"},previous);
 assert.equal(result.result,"UNCERTAIN");
 assert.equal(result.completedAt,undefined);
 assert.equal(result.reconciledAt,undefined);
});

test("mutation reconciliation does not claim success when no resolver is configured",async()=>{
 const executor=new AvitoMutationExecutor({config,fetchImpl:async()=>{throw new Error("must not be called");}});
 const previous:any={id:"execution-1",actionPlanId:"plan-1",result:"UNCERTAIN",startedAt:"2026-11-08T11:59:00.000Z"};
 const result=await executor.reconcile({...plan,actionType:"CPX_SET_MANUAL"},previous);
 assert.equal(result.result,"UNCERTAIN");
 assert.match(result.sanitizedError??"",/resolver is not configured/);
});


test("CPX mutation requires a fresh live preflight before sending a write request",async()=>{
 const operation=AVITO_OPERATIONS.cpxSetManual as any;
 const wasExecutable=operation.executable;
 operation.executable=true;
 try {
  let preflightCalled=false;
  const executor=new AvitoMutationExecutor({
   config,
   cpxMutationPreflight:{async check(intent){preflightCalled=true;assert.equal(intent.itemId,"123");return {ready:false,blockers:["stale"]};}},
   fetchImpl:async(url)=>String(url).endsWith("/token")
    ? new Response(JSON.stringify({access_token:"token",expires_in:3600}),{status:200,headers:{"content-type":"application/json"}})
    : (()=>{throw new Error("mutation request must not be sent");})()
  });
  const cpxPlan:any={...plan,actionType:"CPX_SET_MANUAL",payload:{itemID:123,actionTypeID:5,bidPenny:700}};
  await assert.rejects(()=>executor.execute(cpxPlan),/preflight blocked: stale/);
  assert.equal(preflightCalled,true);
 } finally {
  operation.executable=wasExecutable;
 }
});

test("CPX mutation fails closed when live preflight is not wired",async()=>{
 const operation=AVITO_OPERATIONS.cpxSetManual as any;
 const wasExecutable=operation.executable;
 operation.executable=true;
 try {
  const executor=new AvitoMutationExecutor({
   config,
   fetchImpl:async(url)=>String(url).endsWith("/token")
    ? new Response(JSON.stringify({access_token:"token",expires_in:3600}),{status:200,headers:{"content-type":"application/json"}})
    : (()=>{throw new Error("mutation request must not be called");})()
  });
  const cpxPlan:any={...plan,actionType:"CPX_SET_MANUAL",payload:{itemID:123,actionTypeID:5,bidPenny:700}};
  await assert.rejects(()=>executor.execute(cpxPlan),/requires a live promotion preflight/);
 } finally {
  operation.executable=wasExecutable;
 }
});
