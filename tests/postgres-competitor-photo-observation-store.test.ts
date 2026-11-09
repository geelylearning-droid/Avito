import test from "node:test";
import assert from "node:assert/strict";
import { PostgresCompetitorObservationStore } from "../src/infrastructure/db/postgres-competitor-observation-store.js";

const listingId="11111111-1111-4111-8111-111111111111";
const snapshotId="22222222-2222-4222-8222-222222222222";
const photo={position:1,fileName:"01-cover.jpg",sha256:"a".repeat(64),scene:"LIVING_ROOM",qualityScore:0.9,
 brightnessScore:0.8,clutterScore:0.1,informationScore:0.9,hasTextOverlay:false,hasWatermark:false,
 width:1600,height:1200,visualFeedback:"Чёткий общий план.",modelConfidence:0.92};

class FakeDb {
 statements:string[]=[];
 released=false;
 async query(sql:string){this.statements.push(sql);return sql.includes("SELECT 1 FROM competitor_listing_snapshots")?{rows:[{id:snapshotId}]}:{rows:[]};}
 async connect(){
  const owner=this;
  return {query:async(sql:string)=>{
   owner.statements.push(sql);
   if(sql.includes("SELECT id FROM competitor_listing_snapshots"))return{rows:[{id:snapshotId}]};
   if(sql.includes("SELECT count(*)"))return{rows:[{count:0}]};
   return{rows:[]};
  },release(){owner.released=true;}};
 }
}

test("persists only derived competitor photo descriptors under the matching snapshot",async()=>{
 const db=new FakeDb();
 const store=new PostgresCompetitorObservationStore(db as never);
 const result=await store.recordPhotoObservations(listingId,snapshotId,[photo],"vision-test");
 assert.deepEqual(result,{saved:1});
 assert.ok(db.statements.some(sql=>sql.includes("INSERT INTO competitor_listing_photo_observations")));
 assert.ok(db.statements.includes("COMMIT"));
 assert.equal(db.released,true);
 assert.ok(!db.statements.some(sql=>sql.includes("content bytea")));
});

test("checks that a photo snapshot belongs to the requested competitor listing",async()=>{
 const db=new FakeDb();
 const store=new PostgresCompetitorObservationStore(db as never);
 const result=await store.snapshotBelongsToListing(listingId,snapshotId);
 assert.equal(result,true);
});

test("rolls back duplicate photo positions before writing a partial gallery",async()=>{
 const db=new FakeDb();
 const store=new PostgresCompetitorObservationStore(db as never);
 await assert.rejects(()=>store.recordPhotoObservations(listingId,snapshotId,[photo,{...photo,sha256:"b".repeat(64)}],"vision-test"),/позиции фотографий должны быть уникальными/);
 assert.ok(db.statements.includes("ROLLBACK"));
 assert.equal(db.statements.filter(sql=>sql.includes("INSERT INTO competitor_listing_photo_observations")).length,0);
 assert.equal(db.released,true);
});
