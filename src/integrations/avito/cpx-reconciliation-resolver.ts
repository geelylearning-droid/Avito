import type { ActionPlan, ExecutionRecord } from "../../domain/model.js";
import type { RemoteExecutionResolver, RemoteExecutionState } from "../../application/execution/reconcile-uncertain.js";
import type { AvitoCpxPromotions } from "./read-only-api.js";

export interface CpxPromotionStateReader {
  cpxPromotions(itemIDs: number[]): Promise<AvitoCpxPromotions>;
}
export interface CpxActionIntentReader {
  findActionPlan(actionPlanId: string): Promise<ActionPlan | null>;
}

type Intent =
  | { kind:"MANUAL"; itemId:number; actionTypeId:number; bidPenny:number; limitPenny:number|null|undefined }
  | { kind:"AUTO"; itemId:number; actionTypeId:number; budgetPenny:number; budgetType:"1d"|"7d"|"30d" }
  | { kind:"REMOVE"; itemId:number };

function positiveInteger(value:unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) > 0;
}
function money(value:unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function intentFromPlan(plan:ActionPlan):Intent|undefined {
  const payload=plan.payload as Record<string,unknown>;
  if(!positiveInteger(payload.itemID)) return undefined;
  const itemId=payload.itemID;
  const op=String(payload.avitoOperation ?? payload.operation ?? plan.actionType).toLowerCase();
  if(op.includes("setmanual") || op.includes("set_manual")){
    if(!positiveInteger(payload.actionTypeID) || !money(payload.bidPenny)) return undefined;
    const limit=payload.limitPenny;
    if(limit!==undefined && limit!==null && !money(limit)) return undefined;
    return {kind:"MANUAL",itemId,actionTypeId:payload.actionTypeID,bidPenny:payload.bidPenny,limitPenny:limit as number|null|undefined};
  }
  if(op.includes("setauto") || op.includes("set_auto")){
    if(!positiveInteger(payload.actionTypeID) || !money(payload.budgetPenny) || !["1d","7d","30d"].includes(String(payload.budgetType))) return undefined;
    return {kind:"AUTO",itemId,actionTypeId:payload.actionTypeID,budgetPenny:payload.budgetPenny,budgetType:payload.budgetType as "1d"|"7d"|"30d"};
  }
  if(op.includes("remove")) return {kind:"REMOVE",itemId};
  return undefined;
}

function classify(raw:AvitoCpxPromotions,itemId:number,intent:Intent):RemoteExecutionState {
  const row=raw.items.find((item)=>item.itemId===itemId);
  if(intent.kind==="REMOVE"){
    // Missing rows are ambiguous until the endpoint's omission semantics are verified.
    if(!row) return "UNKNOWN";
    if(row.manualPromotion===null && row.autoPromotion===null) return "SUCCEEDED";
    return "UNKNOWN";
  }
  if(!row || row.actionTypeId!==intent.actionTypeId) return "UNKNOWN";
  if(intent.kind==="MANUAL"){
    const actual=row.manualPromotion;
    if(!actual || row.autoPromotion!==null || actual.bidPenny!==intent.bidPenny) return "UNKNOWN";
    if(intent.limitPenny!==undefined && actual.limitPenny!==intent.limitPenny) return "UNKNOWN";
    return "SUCCEEDED";
  }
  const actual=row.autoPromotion;
  return actual && row.manualPromotion===null && actual.budgetPenny===intent.budgetPenny && actual.budgetType===intent.budgetType
    ? "SUCCEEDED" : "UNKNOWN";
}

export class AvitoCpxReconciliationResolver implements RemoteExecutionResolver {
  constructor(private readonly reader:CpxPromotionStateReader, private readonly intents:CpxActionIntentReader){}
  async resolve(input:{actionPlanId:string;executionRecord:ExecutionRecord}):Promise<RemoteExecutionState>{
    try{
      if(input.executionRecord.actionPlanId!==input.actionPlanId || !input.executionRecord.id.trim()) return "UNKNOWN";
      const plan=await this.intents.findActionPlan(input.actionPlanId);
      if(!plan || plan.id!==input.actionPlanId) return "UNKNOWN";
      const intent=intentFromPlan(plan);
      if(!intent) return "UNKNOWN";
      return classify(await this.reader.cpxPromotions([intent.itemId]),intent.itemId,intent);
    }catch{
      return "UNKNOWN";
    }
  }
}
