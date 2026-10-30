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
        bids:[{valuePenny:700,minForecast:10,maxForecast:20,compare:5}],
        bidPenny:500,
        limitPenny:50000,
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
  assert.equal(result.manual?.minBidPenny,100);
  assert.equal(result.manual?.maxBidPenny,5000);
  assert.equal(result.manual?.minLimitPenny,1000);
  assert.equal(result.manual?.maxLimitPenny,50000);
  assert.equal(result.manual?.recBidPenny,700);
  assert.equal(result.manual?.bidPenny,500);
  assert.equal(result.manual?.limitPenny,50000);
  assert.ok(calls.some((url)=>url.endsWith("/cpxpromo/1/getBids/123456")));
});

test("typed CPX bid read fails closed on malformed numeric limits", async () => {
  const fetchImpl=async (url:string) => {
    if (url.endsWith("/token")) {
      return new Response(JSON.stringify({access_token:"token",expires_in:3600}),{status:200});
    }
    return new Response(JSON.stringify({actionTypeID:5,selectedType:"manual",manual:{minBidPenny:-1,maxBidPenny:5000,minLimitPenny:1000,maxLimitPenny:50000,recBidPenny:700,bids:[{valuePenny:700,minForecast:10,maxForecast:20,compare:5}],bidPenny:500,limitPenny:50000},auto:null}),{status:200});
  };
  const api=new AvitoReadOnlyApi({
    baseUrl:"https://api.avito.ru",
    clientId:"client",
    clientSecret:"secret",
    timeoutMs:5000,
    statsMinIntervalMs:0,
  },fetchImpl as typeof fetch);
  await assert.rejects(()=>api.cpxBids(123456),/Invalid CPX manual.minBidPenny/);
});

test("typed CPX promotion read validates current manual and auto state", async () => {
  const fetchImpl=async (url:string) => {
    if (url.endsWith("/token")) return new Response(JSON.stringify({access_token:"token",expires_in:3600}),{status:200});
    return new Response(JSON.stringify({items:[{
      itemID:123456, actionTypeID:5,
      manualPromotion:{bidPenny:500,limitPenny:50000},
      autoPromotion:null,
    }]}),{status:200});
  };
  const api=new AvitoReadOnlyApi({
    baseUrl:"https://api.avito.ru", clientId:"client", clientSecret:"secret",
    timeoutMs:5000, statsMinIntervalMs:0,
  },fetchImpl as typeof fetch);
  const result=await api.cpxPromotions([123456]);
  assert.equal(result.items.length,1);
  assert.equal(result.items[0]?.manualPromotion?.bidPenny,500);
  assert.equal(result.items[0]?.manualPromotion?.limitPenny,50000);
  assert.equal(result.items[0]?.autoPromotion,null);
});

test("typed CPX promotion read rejects an invalid item identity", async () => {
  const fetchImpl=async (url:string) => {
    if (url.endsWith("/token")) return new Response(JSON.stringify({access_token:"token",expires_in:3600}),{status:200});
    return new Response(JSON.stringify({items:[{itemID:0,actionTypeID:5,manualPromotion:null,autoPromotion:null}]}),{status:200});
  };
  const api=new AvitoReadOnlyApi({
    baseUrl:"https://api.avito.ru", clientId:"client", clientSecret:"secret",
    timeoutMs:5000, statsMinIntervalMs:0,
  },fetchImpl as typeof fetch);
  await assert.rejects(()=>api.cpxPromotions([123456]),/Invalid CPX promotion item identity/);
});


test("typed CPX promotion read accepts an empty state after removal", async () => {
  const fetchImpl=async (url:string) => {
    if (url.endsWith("/token")) return new Response(JSON.stringify({access_token:"token",expires_in:3600}),{status:200});
    return new Response(JSON.stringify({items:[]}),{status:200});
  };
  const api=new AvitoReadOnlyApi({baseUrl:"https://api.avito.ru",clientId:"client",clientSecret:"secret",timeoutMs:5000,statsMinIntervalMs:0},fetchImpl as typeof fetch);
  assert.deepEqual((await api.cpxPromotions([123456])).items,[]);
});

test("typed CPX promotion read rejects unrequested and duplicate item identities", async () => {
  const makeApi=(items:unknown[])=>new AvitoReadOnlyApi({baseUrl:"https://api.avito.ru",clientId:"client",clientSecret:"secret",timeoutMs:5000,statsMinIntervalMs:0},(async(url:string)=>{
    if(url.endsWith("/token"))return new Response(JSON.stringify({access_token:"token",expires_in:3600}),{status:200});
    return new Response(JSON.stringify({items}),{status:200});
  }) as typeof fetch);
  const row={itemID:123456,actionTypeID:5,manualPromotion:null,autoPromotion:null};
  await assert.rejects(()=>makeApi([{...row,itemID:999999}]).cpxPromotions([123456]),/unrequested item/);
  await assert.rejects(()=>makeApi([row,row]).cpxPromotions([123456]),/duplicate item/);
});
