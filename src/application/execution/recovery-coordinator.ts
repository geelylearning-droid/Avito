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
}): Promise<{ discovered: number; claimed: number; reconciled: number; held: number; failed: number }> {
  if (!input.store.listRecoverableExecutions || !input.store.claimRecovery || !input.store.activeReservationKopecks) {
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
  for(const record of records){
    if(seen.has(record.id)) throw new Error("Recovery store returned duplicate execution record");
    seen.add(record.id);
  }
  let claimed=0,reconciled=0,held=0,failed=0;
  for(const record of records){
    try{
      if(!await input.store.claimRecovery(record.id,input.now,claimStaleBefore)) continue;
      claimed+=1;
      const amount=await input.store.activeReservationKopecks(record.actionPlanId);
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
  return {discovered:records.length,claimed,reconciled,held,failed};
}
