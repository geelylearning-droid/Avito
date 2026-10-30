import test from "node:test";
import assert from "node:assert/strict";
import { AvitoReadOnlyApi } from "../src/integrations/avito/read-only-api.js";

test("typed CPX bid read validates the promotion contract fields", async () => {
  const calls:string[]=[];
  const fetchImpl=async (url:string, init:RequestInit) => {
    calls.push(url);
    if (url.endsWith("/token")) {
      return new Response(JSON.stringify({access_token:"token",expires_in:3600}),{status:200,headers:{"content-type":"application/json"}});
    }
    return new Response(JSON.stringify({
      actionTypeID:5,
      selectedType:"manual",
      manual:{
        minBidPenny:100,
        maxBidPenny:5000,
        minLimitPenny:1000,
        maxLimitPenny:50000,
        recBidPenny:700,
      },
      auto:null,
    }),{status:200,headers:{"content-type":"application/json"}});
  };
  const api=new AvitoReadOnlyApi({
    baseUrl:"https://api.avito.ru",
    clientId:"client",
    clientSecret:"secret",
    timeoutMs:5000,
    statsMinIntervalMs:0,
  },fetchImpl as typeof fetch);
  const result=await api.cpxBids(123456);
  assert.equal(result.itemId,123456);
  assert.equal(result.actionTypeId,5);
  assert.equal(result.selectedType,"manual");
  assert.equal(result.minBidPenny,100);
  assert.equal(result.maxBidPenny,5000);
  assert.equal(result.minLimitPenny,1000);
  assert.equal(result.maxLimitPenny,50000);
  assert.equal(result.recBidPenny,700);
  assert.ok(calls.some((url)=>url.endsWith("/cpxpromo/1/getBids/123456")));
});

test("typed CPX bid read fails closed on malformed numeric limits", async () => {
  const fetchImpl=async (url:string) => {
    if (url.endsWith("/token")) {
      return new Response(JSON.stringify({access_token:"token",expires_in:3600}),{status:200});
    }
    return new Response(JSON.stringify({actionTypeID:5,selectedType:"manual",manual:{minBidPenny:-1}}),{status:200});
  };
  const api=new AvitoReadOnlyApi({
    baseUrl:"https://api.avito.ru",
    clientId:"client",
    clientSecret:"secret",
    timeoutMs:5000,
    statsMinIntervalMs:0,
  },fetchImpl as typeof fetch);
  await assert.rejects(()=>api.cpxBids(123456),/Invalid CPX minBidPenny/);
});
