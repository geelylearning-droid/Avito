import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {PostgresMetricSourceArtifactStore} from "../src/infrastructure/db/postgres-metric-source-artifact-store.js";

test("stores UTF-8 CSV bytes with a server-computed SHA-256",async()=>{
 const bytes=Buffer.from("listing_id,views,contacts\n123,100,8\n","utf8");
 let params:unknown[]=[];
 const db={query:async(_sql:string,p?:unknown[])=>{params=p??[];return {rows:[{uploaded_at:"2026-11-09T10:00:00.000Z"}]};}};
 const store=new PostgresMetricSourceArtifactStore(db);
 const artifact=await store.create("../metrics.csv","text/csv; charset=utf-8",bytes);
 assert.match(artifact.id,/^[0-9a-f-]{36}$/i);
 assert.equal(artifact.fileName,".._metrics.csv");
 assert.equal(artifact.sha256,createHash("sha256").update(bytes).digest("hex"));
 assert.equal(params[2],bytes.length);
 assert.equal(params[3],artifact.sha256);
 assert.equal(params[4],bytes);
});

test("rejects non-CSV, oversized, invalid UTF-8 and unsafe file names",async()=>{
 const db={query:async()=>({rows:[{uploaded_at:new Date().toISOString()}]})};
 const store=new PostgresMetricSourceArtifactStore(db);
 await assert.rejects(()=>store.create("metrics.csv","application/json",Buffer.from("{}")),/только CSV/);
 await assert.rejects(()=>store.create("metrics.csv","text/csv",Buffer.alloc(10*1024*1024+1)),/10 МБ/);
 await assert.rejects(()=>store.create("metrics.csv","text/csv",Buffer.from([0xff,0xfe])),/UTF-8/);
 await assert.rejects(()=>store.create("metrics.txt","text/csv",Buffer.from("a,b\n1,2")),/\.csv/);
});

test("verifies the uploaded artifact bytes and rejects missing or mismatched evidence",async()=>{
 const bytes=Buffer.from("listing_id,views,contacts\n123,100,8\n","utf8");
 const sha=createHash("sha256").update(bytes).digest("hex");
 const db={query:async(_sql:string)=>({rows:[{id:"00000000-0000-4000-8000-000000000001",file_name:"metrics.csv",media_type:"text/csv",byte_size:bytes.length,sha256:sha,content:bytes,uploaded_at:"2026-11-09T10:00:00.000Z"}]})};
 const store=new PostgresMetricSourceArtifactStore(db);
 const verified=await store.verify("00000000-0000-4000-8000-000000000001",sha);
 assert.equal(verified.status,"VERIFIED");
 assert.equal((await store.verify("00000000-0000-4000-8000-000000000001","a".repeat(64))).status,"HASH_MISMATCH");
 assert.equal((await store.verify("not-an-id",sha)).status,"MISSING");
});

test("detects changed stored bytes even if the stored digest column is unchanged",async()=>{
 const bytes=Buffer.from("tampered bytes","utf8"),expected="a".repeat(64);
 const db={query:async()=>({rows:[{id:"00000000-0000-4000-8000-000000000001",file_name:"metrics.csv",media_type:"text/csv",byte_size:bytes.length,sha256:expected,content:bytes,uploaded_at:"2026-11-09T10:00:00.000Z"}]})};
 const store=new PostgresMetricSourceArtifactStore(db);
 assert.equal((await store.verify("00000000-0000-4000-8000-000000000001",expected)).status,"HASH_MISMATCH");
});
