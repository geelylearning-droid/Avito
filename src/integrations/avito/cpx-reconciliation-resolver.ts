import type { ActionPlan, ExecutionRecord } from "../../domain/model.js";
import type { RemoteExecutionResolver, RemoteExecutionState } from "../../application/execution/reconcile-uncertain.js";
import type { AvitoCpxPromotions } from "./read-only-api.js";
import { AvitoIntegrationError } from "./types.js";

export interface CpxPromotionStateReader {
  cpxPromotions(itemIDs: number[]): Promise<AvitoCpxPromotions>;
}
export interface CpxActionIntentReader {
  findActionPlan(actionPlanId: string): Promise<ActionPlan | null>;
}

function itemIdFromRecord(record: ExecutionRecord): number {
  const raw = record.externalCorrelationId;
  if (!raw || !/^\d+$/.test(raw)) throw new AvitoIntegrationError("Recovery record has no valid Avito item correlation id","CONTRACT");
  const id=Number(raw);
  if(!Number.isSafeInteger(id)||id<=0) throw new AvitoIntegrationError("Recovery record has invalid Avito item correlation id","CONTRACT");
  return id;
}

type Intent =
  | { kind:"MANUAL"; actionTypeId:number; bidPenny:number; limitPenny:number|null|undefined }
  | { kind:"AUTO"; actionTypeId:number; budgetPenny:number; budgetType:string }
  | { kind:"REMOVE" };

function positiveInteger(value:unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0;
}
function money(value:unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function intentFromPlan(plan:ActionPlan):Intent|undefined {
  const payload=plan.payload as Record<string,unknown>;
  const op=String(payload.avitoOperation ?? payload.operation ?? plan.actionType).toLowerCase();
  if(op.includes("setmanual") || op.includes("set_manual")){
    if(!positiveInteger(payload.actionTypeID) || !money(payload.bidPenny)) return undefined;
    const limit=payload.limitPenny;
    if(limit!==undefined && limit!==null && !money(limit)) return undefined;
    return {kind:"MANUAL",actionTypeId:payload.actionTypeID,bidPenny:payload.bidPenny,limitPenny:limit as number|null|undefined};
  }
  if(op.includes("setauto") || op.includes("set_auto")){
    if(!positiveInteger(payload.actionTypeID) || !money(payload.budgetPenny) || typeof payload.budgetType!=="string") return undefined;
    return {kind:"AUTO",actionTypeId:payload.actionTypeID,budgetPenny:payload.budgetPenny,budgetType:payload.budgetType};
  }
  if(op.includes("remove")) return {kind:"REMOVE"};
  return undefined;
}

function classify(raw:AvitoCpxPromotions,itemId:number,intent:Intent):RemoteExecutionState {
  const row=raw.items.find((item)=>item.itemId===itemId);
  if(intent.kind==="REMOVE"){
    if(!row) return "SUCCEEDED";
    if(row.manualPromotion===null && row.autoPromotion===null) return "SUCCEEDED";
    return "UNKNOWN";
  }
  if(!row || row.actionTypeId!==intent.actionTypeId) return "UNKNOWN";
  if(intent.kind==="MANUAL"){
    const actual=row.manualPromotion;
    if(!actual || actual.bidPenny!==intent.bidPenny) return "UNKNOWN";
    if(intent.limitPenny!==undefined && actual.limitPenny!==intent.limitPenny) return "UNKNOWN";
    return "SUCCEEDED";
  }
  const actual=row.autoPromotion;
  return actual && actual.budgetPenny===intent.budgetPenny && actual.budgetType===intent.budgetType
    ? "SUCCEEDED" : "UNKNOWN";
}

export class AvitoCpxReconciliationResolver implements RemoteExecutionResolver {
  constructor(private readonly reader:CpxPromotionStateReader, private readonly intents:CpxActionIntentReader){}
  async resolve(input:{actionPlanId:string;executionRecord:ExecutionRecord}):Promise<RemoteExecutionState>{
    const itemId=itemIdFromRecord(input.executionRecord);
    try{
      const plan=await this.intents.findActionPlan(input.actionPlanId);
      if(!plan) return "UNKNOWN";
      const intent=intentFromPlan(plan);
      if(!intent) return "UNKNOWN";
      return classify(await this.reader.cpxPromotions([itemId]),itemId,intent);
    }catch{
      return "UNKNOWN";
    }
  }
}
