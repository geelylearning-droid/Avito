import { randomUUID } from "node:crypto";
import type { AvitoItemMetric } from "../../integrations/avito/stats.js";

export interface AvitoStatsSource {
  itemStats(accountId: number, itemIds: number[], dateFrom: string, dateTo: string): Promise<AvitoItemMetric[]>;
}
export interface TrackedAvitoListing { id: string; externalItemId: string; }
export interface AvitoStatsStore {
  listTrackedListings(): Promise<TrackedAvitoListing[]>;
  saveMetricWindows(input: {
    from: string; to: string; capturedAt: string;
    metrics: readonly { id: string; listingId: string; externalItemId: string; metric: AvitoItemMetric }[];
  }): Promise<void>;
}

function validIso(value:string):boolean{return Number.isFinite(Date.parse(value));}
export async function syncAvitoStats(input: {
  source: AvitoStatsSource; store: AvitoStatsStore; accountId: number;
  from: string; to: string; capturedAt: string;
}): Promise<{ requested: number; received: number; saved: number }> {
  if(!validIso(input.from)||!validIso(input.to)||!validIso(input.capturedAt)) throw new Error("Avito stats timestamps must be valid ISO dates");
  if (!(input.from < input.to)) throw new Error("Avito stats window must satisfy from < to");
  if(Date.parse(input.capturedAt)<Date.parse(input.to)) throw new Error("Avito stats capture cannot precede evidence window end");
  const listings=await input.store.listTrackedListings();
  const byExternalId=new Map<string,TrackedAvitoListing>();
  const itemIds:number[]=[];
  for(const listing of listings) {
    const itemId=Number(listing.externalItemId);
    if(!Number.isSafeInteger(itemId) || itemId <= 0) throw new Error("Tracked listing has invalid Avito item id");
    if(byExternalId.has(listing.externalItemId)) throw new Error("Duplicate tracked Avito item id");
    byExternalId.set(listing.externalItemId,listing);
    itemIds.push(itemId);
  }
  if(itemIds.length===0) return {requested:0,received:0,saved:0};
  const metrics=await input.source.itemStats(input.accountId,itemIds,input.from,input.to);
  const returnedIds=new Set<number>();
  for(const metric of metrics) {
    if(returnedIds.has(metric.itemId)) throw new Error("Avito stats returned duplicate item id");
    returnedIds.add(metric.itemId);
  }
  if(returnedIds.size !== itemIds.length || itemIds.some((itemId) => !returnedIds.has(itemId))) {
    const missing=itemIds.filter((itemId)=>!returnedIds.has(itemId));
    const unexpected=metrics.map((metric)=>metric.itemId).filter((itemId)=>!byExternalId.has(String(itemId)));
    throw new Error(`Avito stats response is incomplete for tracked listings; missing=${missing.join(",")||"none"}; unexpected=${unexpected.join(",")||"none"}`);
  }
  const rows=metrics.map((metric) => {
    for(const [name,value] of Object.entries({
      impressions:metric.impressions,views:metric.views,contacts:metric.contacts,allSpendingKopecks:metric.allSpendingKopecks,
    })) {
      if(value === undefined) throw new Error("Avito stats response is missing required metric " + name);
      if(!Number.isSafeInteger(value) || value < 0) throw new Error("Avito stats response has invalid required metric " + name);
    }
    const listing=byExternalId.get(String(metric.itemId));
    if(!listing) throw new Error("Avito stats returned an untracked item id");
    return {id:randomUUID(),listingId:listing.id,externalItemId:listing.externalItemId,metric};
  });
  await input.store.saveMetricWindows({from:input.from,to:input.to,capturedAt:input.capturedAt,metrics:rows});
  return {requested:itemIds.length,received:metrics.length,saved:rows.length};
}
