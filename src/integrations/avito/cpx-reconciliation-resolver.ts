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

function classify(raw: unknown, itemId: number): RemoteExecutionState {
  if(!raw || typeof raw!=="object") return "UNKNOWN";
  const root=raw as Record<string,unknown>;
  const candidates=[root.promotions,root.result,root.items].find(Array.isArray) as unknown[]|undefined;
  if(!candidates) return "UNKNOWN";
  const row=candidates.find((value)=>{
    if(!value||typeof value!=="object") return false;
    const x=value as Record<string,unknown>;
    return x.itemID===itemId || x.itemId===itemId || x.id===itemId;
  });
  if(!row) return "UNKNOWN";
  const x=row as Record<string,unknown>;
  const active=x.active ?? x.isActive ?? x.enabled;
  if(active===true) return "SUCCEEDED";
  if(active===false) return "UNKNOWN";
  return "UNKNOWN";
}

export class AvitoCpxReconciliationResolver implements RemoteExecutionResolver {
  constructor(private readonly reader:CpxPromotionStateReader){}
  async resolve(input:{actionPlanId:string;executionRecord:ExecutionRecord}):Promise<RemoteExecutionState>{
    const itemId=itemIdFromRecord(input.executionRecord);
    try{
      return classify(await this.reader.cpxPromotions([itemId]),itemId);
    }catch{
      return "UNKNOWN";
    }
  }
}
