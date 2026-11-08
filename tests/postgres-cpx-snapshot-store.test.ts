import test from "node:test";
import assert from "node:assert/strict";
import { PostgresCpxSnapshotStore } from "../src/infrastructure/db/postgres-cpx-snapshot-store.js";

test("CPX read snapshot stores the quote fields without performing a mutation",async()=>{
 const calls:Array<{sql:string;params:unknown[]|undefined}>=[];
 const store=new PostgresCpxSnapshotStore({async query(sql,params){calls.push({sql,params});return{rows:[]};}});
 const id=await store.record({listingId:"00000000-0000-4000-8000-000000000001",externalItemId:"123456",actionTypeId:7,selectedType:"manual",fetchedAt:"2026-11-08T19:00:00.000Z",manual:{recommendedBidKopecks:25000,minBidKopecks:10000,maxBidKopecks:50000},auto:null});
 assert.ok(id);
 assert.equal(calls.length,1);
 assert.match(calls[0]!.sql,/INSERT INTO promotion_cpx_snapshots/);
 assert.deepEqual(calls[0]!.params?.slice(6),[25000,10000,50000,null,null]);
});

test("CPX snapshot rejects invalid ids, timestamps and money",async()=>{
 const store=new PostgresCpxSnapshotStore({async query(){return{rows:[]};}});
 const base={listingId:"00000000-0000-4000-8000-000000000001",externalItemId:"123456",actionTypeId:7,selectedType:"manual",fetchedAt:"2026-11-08T19:00:00.000Z",manual:null,auto:null};
 await assert.rejects(()=>store.record({...base,manual:{recommendedBidKopecks:-1,minBidKopecks:null,maxBidKopecks:null}}),/Некорректное значение CPX/);
 await assert.rejects(()=>store.record({...base,actionTypeId:0}),/Некорректные метаданные CPX/);
});
