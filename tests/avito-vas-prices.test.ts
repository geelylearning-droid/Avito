import test from "node:test";
import assert from "node:assert/strict";
import { AvitoReadOnlyApi } from "../src/integrations/avito/read-only-api.js";

const config={baseUrl:"https://api.avito.ru",clientId:"client",clientSecret:"secret",timeoutMs:5000,statsMinIntervalMs:0};
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
function makeApi(handler:(url:string,init:RequestInit)=>Promise<Response>){
 return new AvitoReadOnlyApi(config,(async(url:string,init:RequestInit)=>handler(url,init)) as typeof fetch);
}

test("VAS prices use account identity and read-only per-item price endpoint",async()=>{
 const calls:Array<{url:string;method:string;body:string|undefined}>=[];
 const api=makeApi(async(url,init)=>{
  calls.push({url,method:init.method??"GET",body:typeof init.body==="string"?init.body:undefined});
  if(url.endsWith("/token"))return response({access_token:"token",expires_in:3600});
  if(url.endsWith("/core/v1/accounts/self"))return response({id:987654});
  return response([{itemId:123456,vas:[{slug:"xl",price:199,priceOld:249},{slug:"x5_7",price:499,priceOld:599}],stickers:[{id:4,title:"Срочно",description:"Объект готов к продаже"}]}]);
 });
 const result=await api.vasPrices([123456]);
 assert.equal(result.userId,987654);
 assert.equal(result.items[0]?.itemId,123456);
 assert.deepEqual(result.items[0]?.services,[{slug:"xl",priceRub:199,priceOldRub:249},{slug:"x5_7",priceRub:499,priceOldRub:599}]);
 assert.equal(result.items[0]?.stickers[0]?.title,"Срочно");
 assert.ok(calls.some(x=>x.url.endsWith("/core/v1/accounts/self")&&x.method==="GET"));
 const priceCall=calls.find(x=>x.url.endsWith("/core/v1/accounts/987654/vas/prices"));
 assert.equal(priceCall?.method,"POST");
 assert.deepEqual(JSON.parse(priceCall?.body??"{}"),{itemIds:[123456]});
});

test("VAS prices reject malformed, duplicate and unrequested listing records",async()=>{
 const make=(payload:unknown)=>makeApi(async(url)=>{
  if(url.endsWith("/token"))return response({access_token:"token"});
  if(url.endsWith("/core/v1/accounts/self"))return response({id:987654});
  return response(payload);
 });
 await assert.rejects(()=>make({vas:[]}).vasPrices([123456]),/expected an array/);
 await assert.rejects(()=>make([{itemId:123456,vas:[{slug:"xl",price:-1}],stickers:[]}]).vasPrices([123456]),/Invalid VAS price/);
 await assert.rejects(()=>make([{itemId:999999,vas:[],stickers:[]}]).vasPrices([123456]),/unrequested VAS itemId/);
 await assert.rejects(()=>make([{itemId:123456,vas:[{slug:"xl",price:100},{slug:"xl",price:200}],stickers:[]}]).vasPrices([123456]),/duplicate VAS slug/);
});

test("VAS price lookup validates requested item ids before making a request",async()=>{
 let calls=0;
 const api=makeApi(async(url)=>{calls++;return response(url.endsWith("/token")?{access_token:"token"}:{id:987654});});
 await assert.rejects(()=>api.vasPrices([]),/1..100 unique/);
 await assert.rejects(()=>api.vasPrices([1,1]),/1..100 unique/);
 assert.equal(calls,0);
});
