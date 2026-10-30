import assert from "node:assert/strict";
import test from "node:test";
import { syncAvitoStats } from "../src/application/ingestion/sync-avito-stats.js";

test("stats ingestion preserves the requested evidence window and listing identity", async () => {
  let saved:any;
  const result=await syncAvitoStats({
    accountId:42,from:"2026-10-01T00:00:00Z",to:"2026-10-02T00:00:00Z",capturedAt:"2026-10-02T00:05:00Z",
    source:{async itemStats(accountId,itemIds,from,to) {
      assert.equal(accountId,42);
      assert.deepEqual(itemIds,[101]);
      assert.equal(from,"2026-10-01T00:00:00Z");
      assert.equal(to,"2026-10-02T00:00:00Z");
      return [{itemId:101,impressions:100,views:10,contacts:2,allSpendingKopecks:5000}];
    }},
    store:{
      async listTrackedListings(){ return [{id:"listing-1",externalItemId:"101"}]; },
      async saveMetricWindows(input){ saved=input; },
    },
  });
  assert.deepEqual(result,{requested:1,received:1,saved:1});
  assert.equal(saved.from,"2026-10-01T00:00:00Z");
  assert.equal(saved.to,"2026-10-02T00:00:00Z");
  assert.equal(saved.metrics[0].listingId,"listing-1");
  assert.equal(saved.metrics[0].externalItemId,"101");
});

test("stats ingestion fails closed on invalid tracked Avito ids", async () => {
  await assert.rejects(syncAvitoStats({
    accountId:42,from:"2026-10-01T00:00:00Z",to:"2026-10-02T00:00:00Z",capturedAt:"2026-10-02T00:05:00Z",
    source:{async itemStats(){ throw new Error("must not call API"); }},
    store:{
      async listTrackedListings(){ return [{id:"listing-1",externalItemId:"not-an-id"}]; },
      async saveMetricWindows(){ throw new Error("must not save"); },
    },
  }),/invalid Avito item id/);
});


test("stats ingestion rejects incomplete snapshots instead of treating missing listings as zero", async () => {
  let saved=false;
  await assert.rejects(syncAvitoStats({
    accountId:42,from:"2026-10-01T00:00:00Z",to:"2026-10-02T00:00:00Z",capturedAt:"2026-10-02T00:05:00Z",
    source:{async itemStats(){ return [{itemId:101,impressions:100,views:10,contacts:2,allSpendingKopecks:5000}]; }},
    store:{
      async listTrackedListings(){ return [{id:"listing-1",externalItemId:"101"},{id:"listing-2",externalItemId:"102"}]; },
      async saveMetricWindows(){ saved=true; },
    },
  }),/response is incomplete.*missing=102/);
  assert.equal(saved,false);
});

test("stats ingestion rejects duplicate item rows", async () => {
  await assert.rejects(syncAvitoStats({
    accountId:42,from:"2026-10-01T00:00:00Z",to:"2026-10-02T00:00:00Z",capturedAt:"2026-10-02T00:05:00Z",
    source:{async itemStats(){ return [{itemId:101,views:10},{itemId:101,views:11}]; }},
    store:{
      async listTrackedListings(){ return [{id:"listing-1",externalItemId:"101"}]; },
      async saveMetricWindows(){ throw new Error("must not save"); },
    },
  }),/duplicate item id/);
});


test("stats ingestion rejects rows missing required economic metrics", async () => {
  let saved=false;
  await assert.rejects(syncAvitoStats({
    accountId:42,from:"2026-10-01T00:00:00Z",to:"2026-10-02T00:00:00Z",capturedAt:"2026-10-02T00:05:00Z",
    source:{async itemStats(){ return [{itemId:101,impressions:100,views:10,contacts:2}]; }},
    store:{
      async listTrackedListings(){ return [{id:"listing-1",externalItemId:"101"}]; },
      async saveMetricWindows(){ saved=true; },
    },
  }),/missing required metric allSpendingKopecks/);
  assert.equal(saved,false);
});

test("stats sync rejects malformed or future evidence windows before calling source",async()=>{
 let calls=0;const source:any={itemStats:async()=>{calls++;return[]}};const store:any={listTrackedListings:async()=>[],saveMetricWindows:async()=>{}};
 await assert.rejects(()=>syncAvitoStats({source,store,accountId:1,from:"bad",to:"2026-10-30T00:00:00Z",capturedAt:"2026-10-30T01:00:00Z"}));
 await assert.rejects(()=>syncAvitoStats({source,store,accountId:1,from:"2026-10-29T00:00:00Z",to:"2026-10-31T00:00:00Z",capturedAt:"2026-10-30T01:00:00Z"}));
 assert.equal(calls,0);
});

test("stats ingestion reports unexpected source ids",async()=>{
 await assert.rejects(syncAvitoStats({
  accountId:42,from:"2026-10-01T00:00:00Z",to:"2026-10-02T00:00:00Z",capturedAt:"2026-10-02T00:05:00Z",
  source:{async itemStats(){return [{itemId:999,impressions:1,views:1,contacts:0,allSpendingKopecks:1}]}},
  store:{async listTrackedListings(){return [{id:"listing-1",externalItemId:"101"}]},async saveMetricWindows(){}},
 }),/missing=101; unexpected=999/);
});
