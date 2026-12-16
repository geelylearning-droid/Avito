import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import pg from "pg";
import { trustedReviewerSigningPayload } from "../src/application/security/trusted-reviewer-auth.js";

const { Pool } = pg;
const baseUrl = process.env.TEST_DATABASE_URL?.trim();
const secret = "pkp-http-test-secret";

function dbUrl(base: string, name: string): string {
  const url = new URL(base); url.pathname = "/" + name; return url.toString();
}
async function freePort(): Promise<number> {
  const server=createServer();
  await new Promise<void>((resolve,reject)=>server.listen(0,"127.0.0.1",()=>resolve()).once("error",reject));
  const address=server.address(); if(!address||typeof address==="string") throw new Error("Could not allocate test port");
  const port=address.port; await new Promise<void>(resolve=>server.close(()=>resolve())); return port;
}
async function waitForServer(url:string, child:ReturnType<typeof spawn>):Promise<void>{
  const deadline=Date.now()+15000;
  while(Date.now()<deadline){
    if(child.exitCode!==null) throw new Error("Content Studio server exited before becoming ready");
    try{const response=await fetch(url+"/health");if(response.ok)return;}catch{}
    await new Promise(resolve=>setTimeout(resolve,150));
  }
  throw new Error("Content Studio server did not become ready");
}
function assertion(method:string,target:string,body:Buffer,propertyIds:string[],roles=["pkp:read","pkp:review"]){
  const timestamp=String(Math.floor(Date.now()/1000));
  const bodySha256=createHash("sha256").update(body).digest("hex");
  const subject="trusted-employee-17";
  const nonce=randomUUID();
  const roleHeader=roles.slice().sort().join(",");
  const propertyHeader=propertyIds.slice().sort().join(",");
  const payload=trustedReviewerSigningPayload({
    method,target,subject,roles:roleHeader,properties:propertyHeader,timestamp,bodySha256,nonce,
  });
  const signature=createHmac("sha256",secret).update(payload).digest("hex");
  return {
    "x-cs-reviewer":subject,"x-cs-roles":roleHeader,"x-cs-properties":propertyHeader,
    "x-cs-timestamp":timestamp,"x-cs-body-sha256":bodySha256,"x-cs-signature":signature,"x-cs-nonce":nonce,
  };
}

test("PKP fact review HTTP API requires trusted identity and enforces property scope", {skip:!baseUrl,timeout:120000}, async()=>{
  const parsed=new URL(baseUrl!);
  const baseDb=decodeURIComponent(parsed.pathname.replace(/^\//,""));
  assert.match(baseDb,/test/i,"TEST_DATABASE_URL must point to a test database");
  assert.ok(["localhost","127.0.0.1"].includes(parsed.hostname),"Integration test is restricted to localhost PostgreSQL");
  const database="pkp_review_http_"+randomUUID().replace(/-/g,"");
  const databaseUrl=dbUrl(baseUrl!,database);
  const workDir=await mkdtemp(join(tmpdir(),"pkp-review-http-"));
  const admin=new Pool({connectionString:baseUrl,max:1});
  let server:ReturnType<typeof spawn>|undefined;
  let output="";
  try{
    await admin.query('CREATE DATABASE "'+database+'"');
    const setup=new Pool({connectionString:databaseUrl,max:1});
    try{
      await setup.query("CREATE EXTENSION IF NOT EXISTS pgcrypto");
      await setup.query("CREATE TABLE properties(id uuid PRIMARY KEY)");
      await setup.query("CREATE TABLE source_records(id uuid PRIMARY KEY DEFAULT gen_random_uuid())");
      for(const migration of ["0061_property_knowledge_profile.sql","0062_property_fact_reviews.sql","0063_property_fact_review_nonces.sql"]){
        await setup.query(await readFile(join(process.cwd(),"migrations",migration),"utf8"));
      }
    }finally{await setup.end();}

    const port=await freePort();
    server=spawn(process.execPath,["--import","tsx","scripts/content-studio-server.ts"],{
      env:{...process.env,DATABASE_URL:databaseUrl,CONTENT_STUDIO_HOST:"127.0.0.1",
        CONTENT_STUDIO_PORT:String(port),CONTENT_STUDIO_MEDIA_DIR:join(workDir,"media"),
        CONTENT_STUDIO_TRUSTED_REVIEWER_SECRET:secret,OPENAI_API_KEY:""},
      stdio:["ignore","pipe","pipe"],
    });
    server.stdout?.setEncoding("utf8").on("data",(chunk:string)=>{output+=chunk;});
    server.stderr?.setEncoding("utf8").on("data",(chunk:string)=>{output+=chunk;});
    const base="http://127.0.0.1:"+port;
    await waitForServer(base,server);

    const propertyId=randomUUID();
    const otherPropertyId=randomUUID();
    const factId=randomUUID();
    const db=new Pool({connectionString:databaseUrl,max:1});
    try{
      await db.query("INSERT INTO properties(id) VALUES($1),($2)",[propertyId,otherPropertyId]);
      await db.query("INSERT INTO property_knowledge_profiles(property_id) VALUES($1),($2)",[propertyId,otherPropertyId]);
      await db.query(
        "INSERT INTO property_facts(id,property_id,scope,field_key,value,normalized_value,status) VALUES($1,$2,'unit','area','{\"value\":\"52.4\"}'::jsonb,'52.4','pending_review')",
        [factId,propertyId],
      );
      await db.query(
        "INSERT INTO property_fact_evidence(fact_id,source_url,excerpt,observed_at,evidence_role) VALUES($1,'passport-document:test','Area shown in signed passport',now(),'supports')",
        [factId],
      );
    }finally{await db.end();}

    const listTarget="/api/pkp/facts?propertyId="+propertyId;
    const unauthorized=await fetch(base+listTarget);
    assert.equal(unauthorized.status,401,"fact listing must require trusted identity");

    const listBody=Buffer.alloc(0);
    // Reuse the exact signed assertion for the replay attempt. Creating a fresh
    // assertion would generate a new nonce and would not exercise replay defense.
    const listAssertion=assertion("GET",listTarget,listBody,[propertyId]);
    const listed=await fetch(base+listTarget,{headers:listAssertion});
    assert.equal(listed.status,200,await listed.clone().text());
    const listJson=await listed.json() as {facts:Array<{id:string;fieldKey:string;evidence:Array<{excerpt:string}>}>};
    assert.equal(listJson.facts.length,1);
    const firstFact=listJson.facts[0];
    assert.ok(firstFact);
    assert.equal(firstFact.id,factId);
    const firstEvidence=firstFact.evidence[0];
    assert.ok(firstEvidence);
    assert.equal(firstEvidence.excerpt,"Area shown in signed passport");
    const replayedList=await fetch(base+listTarget,{headers:listAssertion});
    assert.equal(replayedList.status,409,"a signed assertion nonce must be single-use");

    const deniedListTarget="/api/pkp/facts?propertyId="+otherPropertyId;
    const deniedList=await fetch(base+deniedListTarget,{headers:assertion("GET",deniedListTarget,listBody,[propertyId])});
    assert.equal(deniedList.status,404,"property scope must not disclose whether another object's facts exist");

    const reviewTarget="/api/pkp/facts/"+factId+"/review";
    const spoofBody=Buffer.from(JSON.stringify({decision:"confirm",note:"checked",reviewerId:"forged-user"}));
    const spoofed=await fetch(base+reviewTarget,{method:"POST",headers:{"Content-Type":"application/json",...assertion("POST",reviewTarget,spoofBody,[propertyId])},body:spoofBody});
    assert.equal(spoofed.status,400,"client-supplied reviewer identity must not be accepted");

    const body=Buffer.from(JSON.stringify({decision:"confirm",note:"Compared with the uploaded passport"}));
    const reviewed=await fetch(base+reviewTarget,{method:"POST",headers:{"Content-Type":"application/json",...assertion("POST",reviewTarget,body,[propertyId])},body});
    assert.equal(reviewed.status,200,await reviewed.clone().text());
    const reviewJson=await reviewed.json() as {reviewed:boolean;status:string};
    assert.equal(reviewJson.reviewed,true);
    assert.equal(reviewJson.status,"confirmed");

    const verifyDb=new Pool({connectionString:databaseUrl,max:1});
    try{
      const audit=await verifyDb.query("SELECT reviewer_id,decision,resulting_status,review_note FROM property_fact_reviews WHERE fact_id=$1",[factId]);
      assert.equal(audit.rowCount,1);
      assert.equal(audit.rows[0].reviewer_id,"trusted-employee-17","audit identity must come from the verified assertion");
      assert.equal(audit.rows[0].decision,"confirm");
      assert.equal(audit.rows[0].resulting_status,"confirmed");
    }finally{await verifyDb.end();}
  }catch(error){
    if(server) throw new Error((error instanceof Error?error.message:String(error))+"\nServer output:\n"+output);
    throw error;
  }finally{
    server?.kill("SIGTERM");
    if(server) await new Promise<void>(resolve=>{if(server!.exitCode!==null)return resolve();server!.once("exit",()=>resolve());setTimeout(()=>{server!.kill("SIGKILL");resolve();},3000);});
    await admin.query('DROP DATABASE IF EXISTS "'+database+'" WITH (FORCE)').catch(()=>undefined);
    await admin.end();
    await rm(workDir,{recursive:true,force:true});
  }
});
