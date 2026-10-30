import type { ExecutionRecord } from "../../domain/model.js";
import type { RemoteExecutionResolver, RemoteExecutionState } from "../../application/execution/reconcile-uncertain.js";
import type { AvitoCpxPromotions } from "./read-only-api.js";
import { AvitoIntegrationError } from "./types.js";

export interface CpxPromotionStateReader {
  cpxPromotions(itemIDs: number[]): Promise<AvitoCpxPromotions>;
}
export interface CpxActionIntentReader {
  findActionPlan(actionPlanId: string): Promise<import("../../domain/model.js").ActionPlan | null>;
}

function itemIdFromRecord(record: ExecutionRecord): number {
  const raw = record.externalCorrelationId;
  if (!raw || !/^\d+$/.test(raw)) throw new AvitoIntegrationError("Recovery record has no valid Avito item correlation id","CONTRACT");
  const id=Number(raw);
  if(!Number.isSafeInteger(id)||id<=0) throw new AvitoIntegrationError("Recovery record has invalid Avito item correlation id","CONTRACT");
  return id;
}

function classify(raw: AvitoCpxPromotions, itemId: number, intent: "SET_MANUAL" | "SET_AUTO" | "REMOVE"): RemoteExecutionState {
  const row=raw.items.find((item)=>item.itemId===itemId);
  if(!row) return "UNKNOWN";

  if(intent==="SET_MANUAL") {
    return row.manualPromotion !== null && row.autoPromotion === null ? "SUCCEEDED" : "UNKNOWN";
  }
  if(intent==="SET_AUTO") {
    return row.autoPromotion !== null && row.manualPromotion === null ? "SUCCEEDED" : "UNKNOWN";
  }

  // The typed endpoint contract currently requires an item row and does not expose a
  // documented tombstone/removal marker. Absence is not proof of successful removal.
  return "UNKNOWN";
}

export class AvitoCpxReconciliationResolver implements RemoteExecutionResolver {
  constructor(private readonly reader:CpxPromotionStateReader, private readonly intents:CpxActionIntentReader){}
  async resolve(input:{actionPlanId:string;executionRecord:ExecutionRecord}):Promise<RemoteExecutionState>{
    const itemId=itemIdFromRecord(input.executionRecord);
    try{
      const plan=await this.intents.findActionPlan(input.actionPlanId);
      if(!plan) return "UNKNOWN";
      const op=String(plan.payload.avitoOperation ?? plan.payload.operation ?? plan.actionType).toLowerCase();
      const intent: "SET_MANUAL" | "SET_AUTO" | "REMOVE" | undefined =
        op.includes("setmanual") || op.includes("set_manual") ? "SET_MANUAL" :
        op.includes("setauto") || op.includes("set_auto") ? "SET_AUTO" :
        op.includes("remove") ? "REMOVE" : undefined;
      if(!intent) return "UNKNOWN";
      return classify(await this.reader.cpxPromotions([itemId]),itemId,intent);
    }catch{
      return "UNKNOWN";
    }
  }
}
