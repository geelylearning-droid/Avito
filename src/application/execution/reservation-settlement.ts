import type { ExecutionRecord } from "../../domain/model.js";
import type { ExecutionStore } from "../../infrastructure/db/execution-contracts.js";

export async function settleExecutionReservation(input:{
 store:ExecutionStore;
 actionPlanId:string;
 record:ExecutionRecord;
 amountKopecks:number;
}):Promise<"COMMITTED"|"RELEASED"|"HELD">{
  if(input.record.result==="UNCERTAIN"){
    await input.store.appendAuditEvent({
      id:crypto.randomUUID(),
      actionPlanId:input.actionPlanId,
      eventType:"FINANCIAL_RESERVATION_HELD",
      actorType:"SYSTEM",
      occurredAt:input.record.completedAt??input.record.startedAt,
      payload:{executionRecordId:input.record.id,reason:"remote_state_uncertain"},
    });
    return "HELD";
  }
  const result=input.record.result==="SUCCEEDED"?"COMMITTED":"RELEASED";
  await input.store.appendFinancialEntry({
    id:crypto.randomUUID(),
    actionPlanId:input.actionPlanId,
    executionRecordId:input.record.id,
    entryType:result,
    amountKopecks:input.amountKopecks,
    occurredAt:input.record.completedAt??input.record.startedAt,
    note:result==="COMMITTED"?"execution succeeded":"execution failed or cancelled",
  });
  return result;
}
