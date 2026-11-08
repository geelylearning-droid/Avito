import test from "node:test";
import assert from "node:assert/strict";
import { PostgresVasPriceSnapshotStore } from "../src/infrastructure/db/postgres-vas-price-snapshot-store.js";

test("VAS price snapshot persists ruble quotes as kopecks without losing an empty snapshot",async()=>{
 const calls:Array<{sql:string;params:unknown[]|undefined}>=[];
 const store=new PostgresVasPriceSnapshotStore({async query(sql,params){calls.push({sql,params});return{rows:[]};}});
 const result=await store.record({listingId:"00000000-0000-4000-8000-000000000001",externalItemId:"123456",avitoUserId:987654,fetchedAt:"2026-11-08T18:00:00.000Z",services:[{slug:"xl",priceRub:199,priceOldRub:249}]});
 assert.ok(result.snapshotId);
 assert.equal(result.serviceCount,1);
 assert.equal(calls.length,1);
 assert.match(calls[0]!.sql,/promotion_vas_price_snapshots/);
 assert.match(calls[0]!.sql,/promotion_vas_price_items/);
 const services=JSON.parse(String(calls[0]!.params?.[5])) as Array<Record<string,unknown>>;
 assert.deepEqual(services,[{slug:"xl",price_kopecks:19900,price_old_kopecks:24900}]);
 const empty=await store.record({listingId:"00000000-0000-4000-8000-000000000002",externalItemId:"123457",avitoUserId:987654,fetchedAt:"2026-11-08T18:01:00.000Z",services:[]});
 assert.equal(empty.serviceCount,0);
 assert.deepEqual(JSON.parse(String(calls[1]!.params?.[5])),[]);
});

test("VAS price snapshot rejects invalid identifiers and money values",async()=>{
 const store=new PostgresVasPriceSnapshotStore({async query(){return{rows:[]};}});
 const base={listingId:"00000000-0000-4000-8000-000000000001",externalItemId:"123456",avitoUserId:987654,fetchedAt:"2026-11-08T18:00:00.000Z"};
 await assert.rejects(()=>store.record({...base,services:[{slug:"xl",priceRub:-1,priceOldRub:null}]}),/Некорректная цена VAS/);
 await assert.rejects(()=>store.record({...base,services:[{slug:"xl",priceRub:10,priceOldRub:-1}]}),/Некорректная старая цена VAS/);
 await assert.rejects(()=>store.record({...base,services:[{slug:"xl",priceRub:10,priceOldRub:null},{slug:"xl",priceRub:12,priceOldRub:null}]}),/повторяющийся VAS slug/);
});
