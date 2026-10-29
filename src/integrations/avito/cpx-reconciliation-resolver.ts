import type { ExecutionRecord } from "../../domain/model.js";
import type { RemoteExecutionResolver, RemoteExecutionState } from "../../application/execution/reconcile-uncertain.js";
import { AvitoIntegrationError } from "./types.js";

export interface CpxPromotionStateReader {
  cpxPromotions(itemIDs: number[]): Promise<unknown>;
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

function classify(raw: unknown, itemId: number, intent: "SET" | "REMOVE"): RemoteExecutionState {
  if(!raw || typeof raw!=="object") return "UNKNOWN";
  const root=raw as Record<string,unknown>;
  const candidates=[root.promotions,root.result,root.items].find(Array.isArray) as unknown[]|undefined;
  if(!candidates) return "UNKNOWN";
  const row=candidates.find((value)=>{
    if(!value||typeof value!=="object") return false;
    const x=value as Record<string,unknown>;
    return x.itemID===itemId || x.itemId===itemId || x.id===itemId;
  });
  if(!row) return intent==="REMOVE" ? "SUCCEEDED" : "UNKNOWN";
  const x=row as Record<string,unknown>;
  const active=x.active ?? x.isActive ?? x.enabled;
  if(active===true) return intent==="SET" ? "SUCCEEDED" : "UNKNOWN";
  if(active===false) return intent==="REMOVE" ? "SUCCEEDED" : "UNKNOWN";
  return "UNKNOWN";
}

export class AvitoCpxReconciliationResolver implements RemoteExecutionResolver {
  constructor(private readonly reader:CpxPromotionStateReader, private readonly intents?:CpxActionIntentReader){}
  async resolve(input:{actionPlanId:string;executionRecord:ExecutionRecord}):Promise<RemoteExecutionState>{
    const itemId=itemIdFromRecord(input.executionRecord);
    try{
      if(!this.intents) return classify(await this.reader.cpxPromotions([itemId]),itemId,"SET");
      const plan=await this.intents.findActionPlan(input.actionPlanId);
      if(!plan) return "UNKNOWN";
      const op=String(plan.payload.avitoOperation ?? plan.payload.operation ?? plan.actionType).toLowerCase();
      const intent: "SET" | "REMOVE" | undefined =
        op.includes("setmanual") || op.includes("set_manual") || op.includes("setauto") || op.includes("set_auto") ? "SET" :
        op.includes("remove") ? "REMOVE" : undefined;
      if(!intent) return "UNKNOWN";
      return classify(await this.reader.cpxPromotions([itemId]),itemId,intent);
    }catch{
      return "UNKNOWN";
    }
  }
}
