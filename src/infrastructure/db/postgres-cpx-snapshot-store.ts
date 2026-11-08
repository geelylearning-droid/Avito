import { randomUUID } from "node:crypto";
interface QueryResult{rows:Array<Record<string,unknown>>}
interface Db{query(sql:string,params?:unknown[]):Promise<QueryResult>}
export interface CpxSnapshotInput{
 listingId:string;externalItemId:string;actionTypeId:number;selectedType:string;fetchedAt:string;
 manual:{recommendedBidKopecks:number|null;minBidKopecks:number|null;maxBidKopecks:number|null}|null;
 auto:{minBudgetKopecks:number|null;maxBudgetKopecks:number|null}|null;
}
export class PostgresCpxSnapshotStore{
 constructor(private readonly db:Db){}
 async record(input:CpxSnapshotInput):Promise<string>{
  if(!/^[0-9a-f-]{36}$/i.test(input.listingId)||!/^\d+$/.test(input.externalItemId))throw new Error("Некорректные идентификаторы CPX снимка");
  if(!Number.isSafeInteger(input.actionTypeId)||input.actionTypeId<=0||!input.selectedType||input.selectedType.length>40||!Number.isFinite(Date.parse(input.fetchedAt)))throw new Error("Некорректные метаданные CPX снимка");
  const money=(v:number|null|undefined)=>{if(v==null)return null;if(!Number.isSafeInteger(v)||v<0||v>100_000_000_00)throw new Error("Некорректное значение CPX");return v;};
  const id=randomUUID();
  await this.db.query(`INSERT INTO promotion_cpx_snapshots(id,listing_id,external_item_id,action_type_id,selected_type,fetched_at,manual_recommended_bid_kopecks,manual_min_bid_kopecks,manual_max_bid_kopecks,auto_min_budget_kopecks,auto_max_budget_kopecks)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
   [id,input.listingId,input.externalItemId,input.actionTypeId,input.selectedType,input.fetchedAt,money(input.manual?.recommendedBidKopecks),money(input.manual?.minBidKopecks),money(input.manual?.maxBidKopecks),money(input.auto?.minBudgetKopecks),money(input.auto?.maxBudgetKopecks)]);
  return id;
 }
}
