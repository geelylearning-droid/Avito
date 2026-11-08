import { randomUUID } from "node:crypto";

interface QueryResult { rows:Array<Record<string,unknown>>; }
interface Db { query(sql:string,params?:unknown[]):Promise<QueryResult>; }

export interface VASPriceSnapshotInput {
  listingId:string;
  externalItemId:string;
  avitoUserId:number;
  fetchedAt:string;
  services:Array<{slug:string;priceRub:number;priceOldRub:number|null}>;
}
export class PostgresVasPriceSnapshotStore {
  constructor(private readonly db:Db) {}
  async record(input:VASPriceSnapshotInput):Promise<{snapshotId:string;serviceCount:number}> {
    if(!/^[0-9a-f-]{36}$/i.test(input.listingId))throw new Error("Некорректный listingId");
    if(!/^\d+$/.test(input.externalItemId)||!Number.isSafeInteger(input.avitoUserId)||input.avitoUserId<=0)throw new Error("Некорректные идентификаторы Avito");
    if(!Number.isFinite(Date.parse(input.fetchedAt)))throw new Error("Некорректное время снимка VAS");
    const seen=new Set<string>();
    const services=input.services.map(service=>{
      if(!service.slug.trim()||service.slug.length>100||seen.has(service.slug))throw new Error("Некорректный или повторяющийся VAS slug");
      seen.add(service.slug);
      if(!Number.isFinite(service.priceRub)||service.priceRub<0||service.priceRub>100_000_000)throw new Error("Некорректная цена VAS");
      if(service.priceOldRub!==null&&(!Number.isFinite(service.priceOldRub)||service.priceOldRub<0||service.priceOldRub>100_000_000))throw new Error("Некорректная старая цена VAS");
      return{slug:service.slug,price_kopecks:Math.round(service.priceRub*100),price_old_kopecks:service.priceOldRub===null?null:Math.round(service.priceOldRub*100)};
    });
    const snapshotId=randomUUID();
    await this.db.query(
      `WITH snapshot AS (
        INSERT INTO promotion_vas_price_snapshots(id,listing_id,external_item_id,avito_user_id,fetched_at)
        VALUES($1,$2,$3,$4,$5) RETURNING id
      ), service_rows AS (
        SELECT * FROM jsonb_to_recordset($6::jsonb) AS x(slug text,price_kopecks bigint,price_old_kopecks bigint)
      )
      INSERT INTO promotion_vas_price_items(snapshot_id,slug,price_kopecks,price_old_kopecks)
      SELECT snapshot.id,service_rows.slug,service_rows.price_kopecks,service_rows.price_old_kopecks
      FROM snapshot CROSS JOIN service_rows`,
      [snapshotId,input.listingId,input.externalItemId,input.avitoUserId,input.fetchedAt,JSON.stringify(services)]
    );
    return{snapshotId,serviceCount:services.length};
  }
  async listHistory(listingId:string,limit=20):Promise<Array<{snapshotId:string;fetchedAt:string;services:Array<{slug:string;priceRub:number;priceOldRub:number|null}>}>> {
    const rows=await this.db.query(
      `SELECT s.id,s.fetched_at,i.slug,i.price_kopecks,i.price_old_kopecks
       FROM promotion_vas_price_snapshots s LEFT JOIN promotion_vas_price_items i ON i.snapshot_id=s.id
       WHERE s.listing_id=$1 ORDER BY s.fetched_at DESC,s.id,i.slug LIMIT $2`,
      [listingId,Math.max(1,Math.min(100,Math.trunc(limit)*30))]
    );
    const groups=new Map<string,{snapshotId:string;fetchedAt:string;services:Array<{slug:string;priceRub:number;priceOldRub:number|null}>}>();
    for(const row of rows.rows){
      const id=String(row.id);
      let group=groups.get(id);
      if(!group){group={snapshotId:id,fetchedAt:row.fetched_at instanceof Date?row.fetched_at.toISOString():new Date(String(row.fetched_at)).toISOString(),services:[]};groups.set(id,group);}
      if(row.slug!==null&&row.slug!==undefined)group.services.push({slug:String(row.slug),priceRub:Number(row.price_kopecks)/100,priceOldRub:row.price_old_kopecks===null?null:Number(row.price_old_kopecks)/100});
    }
    return [...groups.values()].slice(0,Math.max(1,Math.min(100,Math.trunc(limit))));
  }
}
