import { randomUUID } from "node:crypto";
import type { ISODateTime } from "../../domain/model.js";
import type { ExecutionStore } from "../../infrastructure/db/execution-contracts.js";
import { reconcileUncertainExecution, type RemoteExecutionResolver } from "./reconcile-uncertain.js";

export async function recoverStaleExecutions(input: {
  store: ExecutionStore;
  resolver: RemoteExecutionResolver;
  now: ISODateTime;
  onError?: (input: { executionRecordId: string; actionPlanId: string; error: unknown }) => void | Promise<void>;
  staleAfterMinutes?: number;
  claimLeaseMinutes?: number;
  limit?: number;
}): Promise<{ discovered: number; claimed: number; reconciled: number; held: number; failed: number; settlementRecovered: number; settlementFailed: number }> {
  if (!input.store.listRecoverableExecutions || !input.store.claimRecovery || !input.store.activeReservationKopecks ) {
    throw new Error("Execution store does not support recovery");
  }
  const nowMs=Date.parse(input.now);
  const staleAfter=input.staleAfterMinutes??15;
  const lease=input.claimLeaseMinutes??5;
  const limit=input.limit??100;
  if(!Number.isFinite(nowMs)||!Number.isSafeInteger(staleAfter)||staleAfter<=0||
     !Number.isSafeInteger(lease)||lease<=0||!Number.isSafeInteger(limit)||limit<=0){
    throw new Error("Invalid recovery configuration");
  }
  const staleBefore=new Date(nowMs-staleAfter*60000).toISOString();
  const claimStaleBefore=new Date(nowMs-lease*60000).toISOString();
  const records=await input.store.listRecoverableExecutions(staleBefore,limit);
  if(records.length>limit) throw new Error("Recovery store returned more records than requested");
  const seen=new Set<string>();
  const seenPlans=new Set<string>();
  for(const record of records){
    if(!record.id.trim()||!record.actionPlanId.trim()) throw new Error("Recovery store returned invalid execution identity");
    if(seen.has(record.id)) throw new Error("Recovery store returned duplicate execution record");
    if(seenPlans.has(record.actionPlanId)) throw new Error("Recovery store returned multiple records for one action plan");
    const startedMs=Date.parse(record.startedAt);
    if(!Number.isFinite(startedMs)||startedMs>nowMs||startedMs>=Date.parse(staleBefore)) throw new Error("Recovery store returned non-stale execution timestamp");
    if(record.result!=="UNCERTAIN"&&record.result!=="IN_PROGRESS") throw new Error("Recovery store returned non-recoverable execution state");
    seen.add(record.id);
    seenPlans.add(record.actionPlanId);
  }
  let claimed=0,reconciled=0,held=0,failed=0,settlementRecovered=0,settlementFailed=0;
  for(const record of records){
    try{
      if(!await input.store.claimRecovery(record.id,input.now,claimStaleBefore)) continue;
      claimed+=1;
      let amount:number;
      if(input.store.findActionPlan){
        const plan=await input.store.findActionPlan(record.actionPlanId);
        if(!plan) throw new Error("Recoverable execution has no persisted action plan");
        if(plan.id!==record.actionPlanId) throw new Error("Recoverable execution action plan identity mismatch");
        const commitment=plan.maxCommitmentKopecks;
        if(commitment===undefined||!Number.isSafeInteger(commitment)||commitment<0) throw new Error("Recoverable execution has invalid financial commitment");
        amount=commitment===0?0:await input.store.activeReservationKopecks(record.actionPlanId);
        if(commitment>0&&amount!==commitment) throw new Error("Recovery reservation does not match action plan commitment");
      }else{
        // Legacy stores cannot prove a zero-cost action, so they remain on the
        // paid fail-closed path and must expose an active reservation.
        amount=await input.store.activeReservationKopecks(record.actionPlanId);
      }
      const result=await reconcileUncertainExecution({
        store:input.store,resolver:input.resolver,record,amountKopecks:amount,now:input.now,
      });
      if(result.settlement==="HELD") held+=1; else reconciled+=1;
    }catch(error){
      failed+=1;
      if(input.onError) {
        try { await input.onError({executionRecordId:record.id,actionPlanId:record.actionPlanId,error}); }
        catch { /* recovery error reporting must not abort the remaining batch */ }
      }
    }
  }
  if(input.store.listPendingExecutionSettlements){
    let pending:Awaited<ReturnType<NonNullable<ExecutionStore["listPendingExecutionSettlements"]>>>;
    try {
      pending=await input.store.listPendingExecutionSettlements(limit);
      if(pending.length>limit) throw new Error("Settlement recovery store returned more records than requested");
    } catch(error) {
      settlementFailed+=1;
      if(input.onError) { try { await input.onError({executionRecordId:"",actionPlanId:"",error}); } catch { /* reporting must not stop recovery */ } }
      pending=[];
    }
    const pendingPlans=new Set<string>();
    for(const item of pending){
      try{
        const {record,amountKopecks}=item;
        if(!await input.store.claimRecovery(record.id,input.now,claimStaleBefore)) continue;
        if(!record.id.trim()||!record.actionPlanId.trim()||
           (record.result!=="SUCCEEDED"&&record.result!=="FAILED"&&record.result!=="CANCELLED")||
           !Number.isSafeInteger(amountKopecks)||amountKopecks<=0) throw new Error("Invalid pending settlement identity or amount");
        if(pendingPlans.has(record.actionPlanId)) throw new Error("Duplicate pending settlement action plan");
        pendingPlans.add(record.actionPlanId);
        if(!input.store.findActionPlan) throw new Error("Settlement recovery requires persisted action plan lookup");
        const plan=await input.store.findActionPlan(record.actionPlanId);
        if(!plan||plan.id!==record.actionPlanId||plan.maxCommitmentKopecks!==amountKopecks) {
          throw new Error("Pending settlement does not match persisted action plan commitment");
        }
        const settlement=await input.store.settleReservation({
          actionPlanId:record.actionPlanId,executionRecordId:record.id,amountKopecks,
          result:record.result,occurredAt:input.now,
        });
        if(settlement==="HELD") throw new Error("Terminal execution cannot remain financially held");
        await input.store.appendAuditEvent({
          id:randomUUID(),actionPlanId:record.actionPlanId,eventType:"EXECUTION_SETTLEMENT_RECOVERED",
          actorType:"SYSTEM",occurredAt:input.now,
          payload:{executionRecordId:record.id,result:record.result,settlement},
        });
        settlementRecovered+=1;
      }catch(error){
        settlementFailed+=1;
        if(input.onError){try{await input.onError({executionRecordId:item.record.id,actionPlanId:item.record.actionPlanId,error});}catch{/* continue */}}
      }
    }
  }
  return {discovered:records.length,claimed,reconciled,held,failed,settlementRecovered,settlementFailed};
}
