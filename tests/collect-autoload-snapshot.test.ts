import assert from "node:assert/strict";
import test from "node:test";
import {collectAndPersistAutoloadSnapshot} from "../src/application/avito/collect-autoload-snapshot.js";
import type {AvitoAutoloadItem,AvitoAutoloadUpload,AvitoAutoloadItemsPage} from "../src/integrations/avito/read-only-api.js";

const upload:AvitoAutoloadUpload={uploadId:8,stats:{count:2,slug:"all",title:"All",sections:[]},events:[],feedUrls:[],source:null,startedAt:null,status:"success",raw:{}};
const otherUpload:AvitoAutoloadUpload={...upload,uploadId:9};
const item=(id:string):AvitoAutoloadItem=>({adId:id,section:{slug:"ok",title:"OK"},messages:[],avitoDateEnd:null,avitoId:null,avitoStatus:"active",feedName:null,url:null,raw:{}});
const page=(n:number,pages:number,total:number,items:AvitoAutoloadItem[]):AvitoAutoloadItemsPage=>({items,meta:{page:n,pages,perPage:2,total}});
const reader=(itemsPage:(n:number)=>Promise<AvitoAutoloadItemsPage>,current:()=>Promise<AvitoAutoloadUpload> = async()=>upload)=>({
 autoloadCurrentUpload:current,autoloadCurrentUploadItems:async({page:n}:{page:number;perPage:number})=>itemsPage(n)
});

test("collector reads every page and persists only after complete collection",async()=>{
 const calls:number[]=[];let persisted=0;let savedUpload:AvitoAutoloadUpload|undefined;
 const result=await collectAndPersistAutoloadSnapshot({accountId:7,upload,pageSize:2,
  reader:reader(async n=>{calls.push(n);return n===1?page(1,2,3,[item("a"),item("b")]):page(2,2,3,[item("c")]);}),
  writer:{async recordSnapshot(input){persisted=input.items.length;savedUpload=input.upload;return {snapshotId:"snap",itemsSaved:input.items.length};}}
 });
 assert.deepEqual(calls,[1,2]);assert.equal(persisted,3);assert.equal(savedUpload?.uploadId,upload.uploadId);
 assert.deepEqual(result,{snapshotId:"snap",itemsSaved:3,pagesRead:2});
});

test("collector never persists a partial or inconsistent report",async()=>{
 let persisted=false;
 const writer={async recordSnapshot(){persisted=true;return {snapshotId:"snap",itemsSaved:0};}};
 await assert.rejects(()=>collectAndPersistAutoloadSnapshot({accountId:7,upload,pageSize:2,
  reader:reader(async()=>page(1,1,2,[item("a")])),writer}),/incomplete/);
 assert.equal(persisted,false);
 await assert.rejects(()=>collectAndPersistAutoloadSnapshot({accountId:7,upload,pageSize:2,
  reader:reader(async n=>n===1?page(1,2,2,[item("a"),item("b")]):page(2,3,2,[item("c")])),writer}),/changed/);
 assert.equal(persisted,false);
});

test("collector rejects upload rollover before collection and during pagination",async()=>{
 let persisted=false;let currentCalls=0;
 const writer={async recordSnapshot(){persisted=true;return {snapshotId:"snap",itemsSaved:1};}};
 await assert.rejects(()=>collectAndPersistAutoloadSnapshot({accountId:7,upload,pageSize:2,
  reader:reader(async()=>page(1,1,1,[item("a")]),async()=>otherUpload),writer}),/changed before collection/);
 currentCalls=0;
 await assert.rejects(()=>collectAndPersistAutoloadSnapshot({accountId:7,upload,pageSize:2,
  reader:reader(async()=>page(1,1,1,[item("a")]),async()=>++currentCalls===1?upload:otherUpload),writer}),/changed during collection/);
 assert.equal(persisted,false);
});

test("collector rejects duplicate identities and page errors before persistence",async()=>{
 let persisted=false;const writer={async recordSnapshot(){persisted=true;return {snapshotId:"snap",itemsSaved:2};}};
 await assert.rejects(()=>collectAndPersistAutoloadSnapshot({accountId:7,upload,pageSize:2,
  reader:reader(async()=>page(1,1,2,[item("a"),item("a")])),writer}),/duplicate/);
 await assert.rejects(()=>collectAndPersistAutoloadSnapshot({accountId:7,upload,pageSize:2,
  reader:reader(async()=>{throw new Error("page unavailable");}),writer}),/page unavailable/);
 assert.equal(persisted,false);
});
