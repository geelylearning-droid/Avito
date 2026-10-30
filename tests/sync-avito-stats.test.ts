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
