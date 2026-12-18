import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { createServer as createHttpServer } from "node:http";
import pg from "pg";
import { chromium } from "playwright";
import { createSyntheticPassportDocx } from "./helpers/synthetic-passport-docx.js";
import { hashEmployeePassword } from "../src/application/auth/employee-auth-crypto.js";
import { PostgresEmployeeAuthStore } from "../src/infrastructure/db/postgres-employee-auth-store.js";
import { PostgresContentStudioStore } from "../src/infrastructure/db/postgres-content-studio-store.js";
import { PostgresListingContentAssignmentStore } from "../src/infrastructure/db/postgres-listing-content-assignment-store.js";
import { createReviewedDraftBatchItemProcessor, runBulkPreparationWorkerOnce } from "../src/application/bulk-publication/preparation-worker.js";
import { PostgresBulkPublicationPreparationStore, type BulkPreparationItem } from "../src/infrastructure/db/postgres-bulk-publication-preparation-store.js";

const { Pool } = pg;
const baseUrl = process.env.TEST_DATABASE_URL?.trim();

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

test("HTTP passport import, review and draft gate are persisted and property-scoped", {skip:!baseUrl,timeout:process.env.RUN_BROWSER_ACCEPTANCE === "1" ? 300_000 : 120_000}, async()=>{
  const parsed=new URL(baseUrl!);
  const baseDb=decodeURIComponent(parsed.pathname.replace(/^\//,""));
  assert.match(baseDb,/test/i,"TEST_DATABASE_URL must point to a test database");
  assert.ok(["localhost","127.0.0.1"].includes(parsed.hostname),"Integration test is restricted to localhost PostgreSQL");
  const suffix=randomUUID().replace(/-/g,"");
  const database="passport_http_test_"+suffix;
  const databaseUrl=dbUrl(baseUrl!,database);
  const workDir=await mkdtemp(join(tmpdir(),"passport-http-test-"));
  const mediaDir=join(workDir,"media");
  const admin=new Pool({connectionString:baseUrl,max:1});
  let server:ReturnType<typeof spawn>|undefined;
  let browser:Awaited<ReturnType<typeof chromium.launch>>|undefined;
  let vision:ReturnType<typeof createHttpServer>|undefined;
  let serverOutput="";
   let copywriterRequests=0;
  const visionPort=await freePort();
  try{
    await admin.query('CREATE DATABASE "'+database+'"');
    const env={...process.env,DATABASE_URL:databaseUrl,CONTENT_STUDIO_MEDIA_DIR:mediaDir,CONTENT_STUDIO_HOST:"127.0.0.1",OPENAI_API_KEY:"synthetic-test-key",OPENAI_API_BASE_URL:"http://127.0.0.1:"+visionPort};
    const setup = new Pool({connectionString:databaseUrl,max:1});
    try {
      await setup.query("CREATE EXTENSION IF NOT EXISTS pgcrypto");
      await setup.query("CREATE TABLE properties (id uuid PRIMARY KEY, property_type text, status text, address text, complex_name text, rooms integer, area_m2 numeric, floor integer, floors_total integer, price_kopecks bigint, available boolean, source_payload jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now())");
      await setup.query("CREATE TABLE source_records (id uuid PRIMARY KEY DEFAULT gen_random_uuid())");
      await setup.query("CREATE TABLE listings (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL REFERENCES properties(id), platform text NOT NULL CHECK (platform = 'avito'), external_item_id text, state text NOT NULL, autonomy_level text NOT NULL CHECK (autonomy_level IN ('L0','L1','L2','L3')), moderation_reason text, published_at timestamptz, activated_at timestamptz, expires_at timestamptz, archived_at timestamptz, last_platform_sync_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (platform, external_item_id))");
      for (const migration of ["0009_content_versions.sql","0011_listing_media.sql","0012_media_semantics.sql","0013_media_analysis_state.sql","0014_media_visual_feedback.sql","0038_content_studio_version_selection.sql","0039_listing_content_assignments.sql","0055_listing_media_storage.sql","0056_listing_media_cover.sql","0059_passport_documents.sql","0060_passport_reviewed_fields.sql","0061_property_knowledge_profile.sql","0062_property_fact_reviews.sql","0063_content_studio_employee_auth.sql","0064_passport_property_binding.sql","0065_passport_document_review_audit.sql","0067_content_generation_audit.sql","0068_bulk_publication_batches.sql","0069_bulk_publication_mapping_templates.sql","0070_bulk_publication_mapping_application.sql","0071_bulk_publication_preparation.sql","0072_bulk_preparation_idempotency_fence.sql"]) {
        const sql = await readFile(join(process.cwd(),"migrations",migration),"utf8");
        await setup.query(sql);
      }
      const authStore = new PostgresEmployeeAuthStore(setup);
      await authStore.createInitialAdmin({
        login: "passport.http.admin",
        displayName: "Passport HTTP Admin",
        passwordHash: await hashEmployeePassword("passport-http-admin-password-2026"),
      });
      await authStore.createUser({
        login: "passport.http.reviewer",
        displayName: "Passport HTTP Reviewer",
        passwordHash: await hashEmployeePassword("passport-http-reviewer-password-2026"),
        role: "reviewer",
      });
    } finally { await setup.end(); }
    vision=createHttpServer((req,res)=>{
       if(req.method!=="POST"||req.url!=="/v1/responses"){res.writeHead(404).end();return;}
       const chunks:Buffer[]=[];
       req.on("data",chunk=>chunks.push(Buffer.from(chunk)));
       req.on("end",()=>{
         const request=JSON.parse(Buffer.concat(chunks).toString("utf8")) as {input?:unknown};
         if(typeof request.input==="string"){
           copywriterRequests++;
           const input=JSON.parse(request.input) as {allowedFacts?:Record<string,string|number>};
           const allowedFacts=input.allowedFacts??{};
           const factKey=Object.keys(allowedFacts)[0];
           const factValue=factKey?String(allowedFacts[factKey]):"";
           const description="Подтверждённая характеристика объекта: "+factValue+". Эти сведения сверены сотрудником с паспортом объекта. Чтобы уточнить дополнительные параметры и согласовать удобное время, напишите нам и договоритесь о просмотре.";
           const variants=[
             {angle:"FACT_FIRST",title:"Объект недвижимости",description,usedFactKeys:factKey?[factKey]:[]},
             {angle:"LIFESTYLE",title:"Объект с проверенными данными",description:description.replace("напишите нам","свяжитесь с нами"),usedFactKeys:factKey?[factKey]:[]},
             {angle:"INVESTMENT",title:"Объект — основные характеристики",description:description.replace("договоритесь о просмотре","обсудите условия просмотра"),usedFactKeys:factKey?[factKey]:[]},
           ];
           res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify({output_text:JSON.stringify({variants})}));
           return;
         }
         res.writeHead(200,{"Content-Type":"application/json"}).end(JSON.stringify({
           output_text:JSON.stringify({
             qualityScore:0.8,brightnessScore:0.7,clutterScore:0.2,attractivenessScore:0.75,
             informationScore:0.9,scene:"INTERIOR",hasTextOverlay:false,hasWatermark:false,
             width:640,height:480,visualFeedback:"Synthetic passport-to-photo acceptance",
           }),
         }));
       });
     });
     await new Promise<void>((resolve,reject)=>vision!.listen(visionPort,"127.0.0.1",()=>resolve()).once("error",reject));
    const port=await freePort();
    server=spawn(process.execPath,["--import","tsx","scripts/content-studio-server.ts"],{env:{...env,CONTENT_STUDIO_PORT:String(port)},stdio:["ignore","pipe","pipe"]});
    server.stdout?.setEncoding("utf8").on("data",(s:string)=>{serverOutput+=s;});
    server.stderr?.setEncoding("utf8").on("data",(s:string)=>{serverOutput+=s;});
    const base="http://127.0.0.1:"+port;
    await waitForServer(base,server);
    const login = await fetch(base+"/api/auth/login",{
      method:"POST",
      headers:{"Content-Type":"application/json",Origin:base},
      body:JSON.stringify({login:"passport.http.admin",password:"passport-http-admin-password-2026"}),
    });
    assert.equal(login.status,200,await login.clone().text());
    const loginBody=await login.json() as {csrfToken:string};
    const setCookie=login.headers.get("set-cookie")??"";
    const sessionToken=/cs_session=([^;,]+)/.exec(setCookie)?.[1];
    const csrfCookie=/cs_csrf=([^;,]+)/.exec(setCookie)?.[1];
    assert.ok(sessionToken);
    assert.ok(csrfCookie);
    const cookie="cs_session="+sessionToken+"; cs_csrf="+csrfCookie;
    const authHeaders=(contentType?:string)=>({
      Origin:base,
      Cookie:cookie,
      "X-CSRF-Token":loginBody.csrfToken,
      ...(contentType?{"Content-Type":contentType}:{}),
    });
    const reviewerLogin=await fetch(base+"/api/auth/login",{
      method:"POST",
      headers:{"Content-Type":"application/json",Origin:base},
      body:JSON.stringify({login:"passport.http.reviewer",password:"passport-http-reviewer-password-2026"}),
    });
    assert.equal(reviewerLogin.status,200,await reviewerLogin.clone().text());
    const reviewerLoginBody=await reviewerLogin.json() as {csrfToken:string};
    const reviewerCookieHeader=reviewerLogin.headers.get("set-cookie")??"";
    const reviewerSession=/cs_session=([^;,]+)/.exec(reviewerCookieHeader)?.[1];
    const reviewerCsrfCookie=/cs_csrf=([^;,]+)/.exec(reviewerCookieHeader)?.[1];
    assert.ok(reviewerSession&&reviewerCsrfCookie);
    const reviewerCookie="cs_session="+reviewerSession+"; cs_csrf="+reviewerCsrfCookie;
    const reviewerHeaders=(contentType?:string)=>({
      Origin:base,Cookie:reviewerCookie,"X-CSRF-Token":reviewerLoginBody.csrfToken,
      ...(contentType?{"Content-Type":contentType}:{}),
    });
    const propertyId=randomUUID();
    const ungrantedPropertyId=randomUUID();
    const propertyDb=new Pool({connectionString:databaseUrl,max:1});
    try {
      await propertyDb.query("INSERT INTO properties(id) VALUES ($1),($2)",[propertyId,ungrantedPropertyId]);
      const authStore=new PostgresEmployeeAuthStore(propertyDb);
      const users=await authStore.listUsers();
      const adminUser=users.find(user=>user.role==="admin");
      const reviewerUser=users.find(user=>user.role==="reviewer");
      assert.ok(adminUser&&reviewerUser);
      await authStore.grantProperty({userId:reviewerUser.id,propertyId,grantedBy:adminUser.id});
    } finally { await propertyDb.end(); }
    const docx=createSyntheticPassportDocx([
      ["Название проекта","Клубный дом «Тестовый»","Подтверждено"],
      ["Адрес","г. Воронеж, ул. Тестовая, д. 10","Подтверждено"],
      ["Район","Центральный","Подтверждено"],
    ]);
    const imported=await fetch(base+"/api/passport/import",{method:"POST",headers:{...authHeaders("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),"X-File-Name":"synthetic-test.docx","X-Property-Id":propertyId},body:new Uint8Array(docx)});
    assert.equal(imported.status,201,await imported.clone().text());
    const importedBody=await imported.json() as {passportId:string;propertyId:string;status:string;suggestedFields:Record<string,string>;verified:boolean};
    assert.equal(importedBody.propertyId,propertyId);
    assert.equal(importedBody.status,"EXTRACTED");
    assert.equal(importedBody.verified,false);
    assert.ok(importedBody.suggestedFields.address);

    const accessible=await fetch(base+"/api/properties/accessible",{headers:{Cookie:reviewerCookie}});
    assert.equal(accessible.status,200,await accessible.clone().text());
    const accessibleBody=await accessible.json() as {properties:Array<{propertyId:string}>};
    assert.deepEqual(accessibleBody.properties.map(item=>item.propertyId),[propertyId],
      "reviewer property picker must expose only explicitly granted properties");

    const adminAccessible=await fetch(base+"/api/properties/accessible",{headers:{Cookie:cookie}});
    assert.equal(adminAccessible.status,200,await adminAccessible.clone().text());
    const adminAccessibleBody=await adminAccessible.json() as {properties:Array<{propertyId:string}>};
    assert.deepEqual(new Set(adminAccessibleBody.properties.map(item=>item.propertyId)),new Set([propertyId,ungrantedPropertyId]),
      "administrator property picker must expose all existing properties without requiring grants");
    const adminPkpFacts=await fetch(base+"/api/pkp/properties/"+ungrantedPropertyId+"/facts",{headers:{Cookie:cookie}});
    assert.equal(adminPkpFacts.status,200,
      "administrator PKP access must not depend on an explicit property grant: "+await adminPkpFacts.clone().text());
    const reviewerPkpFacts=await fetch(base+"/api/pkp/properties/"+ungrantedPropertyId+"/facts",{headers:{Cookie:reviewerCookie}});
    assert.equal(reviewerPkpFacts.status,404,"reviewer PKP access must require an explicit property grant");

    const factDb=new Pool({connectionString:databaseUrl,max:1});
    let ungrantedFactId:string;
    try{
      const inserted=await factDb.query(
        "INSERT INTO property_facts(property_id,scope,field_key,value,normalized_value,status) VALUES($1,'unit','adminAccessProbe',to_jsonb('probe'::text),'probe','pending_review') RETURNING id::text",
        [ungrantedPropertyId],
      );
      ungrantedFactId=inserted.rows[0].id;
    }finally{await factDb.end();}
    const adminFactReview=await fetch(base+"/api/pkp/facts/"+ungrantedFactId+"/review",{
      method:"POST",headers:authHeaders("application/json"),
      body:JSON.stringify({decision:"reject",note:"Integration test: administrator can review without a property grant."}),
    });
    assert.equal(adminFactReview.status,200,await adminFactReview.clone().text());
    const reviewerFactReview=await fetch(base+"/api/pkp/facts/"+ungrantedFactId+"/review",{
      method:"POST",headers:reviewerHeaders("application/json"),
      body:JSON.stringify({decision:"reject",note:"Integration test: reviewer must not cross property grants."}),
    });
    assert.equal(reviewerFactReview.status,404,"reviewer PKP mutations must require an explicit property grant");

    const reviewerUpload=await fetch(base+"/api/passport/import",{
      method:"POST",
      headers:{...reviewerHeaders("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),"X-File-Name":"reviewer-passport.docx","X-Property-Id":propertyId},
      body:new Uint8Array(docx),
    });
    assert.equal(reviewerUpload.status,201,await reviewerUpload.clone().text());
    const reviewerPassport=await reviewerUpload.json() as {passportId:string;propertyId:string;suggestedFields:Record<string,string>};
    assert.equal(reviewerPassport.propertyId,propertyId);
    const reviewerReview=await fetch(base+"/api/passport/review",{
      method:"POST",headers:reviewerHeaders("application/json"),
      body:JSON.stringify({passportId:reviewerPassport.passportId,propertyId:ungrantedPropertyId,confirmedFields:reviewerPassport.suggestedFields}),
    });
    assert.equal(reviewerReview.status,200,await reviewerReview.clone().text());
    const reviewerReviewBody=await reviewerReview.json() as {propertyId:string};
    assert.equal(reviewerReviewBody.propertyId,propertyId,
      "review must use the persisted passport property, not the client-supplied property ID");
    const reviewerAuditDb=new Pool({connectionString:databaseUrl,max:1});
    try {
      const audit=await reviewerAuditDb.query(
        "SELECT reviewer_user_id::text,property_id::text,decision,reviewed_fields FROM passport_document_reviews WHERE passport_id=$1",
        [reviewerPassport.passportId],
      );
      assert.equal(audit.rows.length,1,"passport review must append exactly one audit event");
      const users=await reviewerAuditDb.query("SELECT id::text,role FROM content_studio_users");
      const reviewerUser=users.rows.find(row=>row.role==="reviewer");
      assert.ok(reviewerUser);
      assert.equal(audit.rows[0]?.reviewer_user_id,reviewerUser.id,
        "reviewer identity must be derived from the authenticated session");
      assert.equal(audit.rows[0]?.property_id,propertyId);
      assert.equal(audit.rows[0]?.decision,"CONFIRM_EXTRACTED_FIELDS");
      assert.deepEqual(audit.rows[0]?.reviewed_fields,reviewerPassport.suggestedFields);
    } finally { await reviewerAuditDb.end(); }

    // Force the exact preflight/write race: keep the grant deletion uncommitted
    // so the HTTP preflight can still see the old grant, then verify the final
    // INSERT waits on FOR SHARE and fails closed after the deletion commits.
    const grantRaceDb=new Pool({connectionString:databaseUrl,max:4});
    const grantRaceClient=await grantRaceDb.connect();
    try{
      const raceUsers=await grantRaceDb.query("SELECT id::text,role FROM content_studio_users WHERE role IN ('admin','reviewer')");
      const raceReviewer=raceUsers.rows.find(row=>row.role==="reviewer");
      const raceAdmin=raceUsers.rows.find(row=>row.role==="admin");
      assert.ok(raceReviewer&&raceAdmin);
      await grantRaceClient.query("BEGIN");
      await grantRaceClient.query(
        "DELETE FROM content_studio_property_grants WHERE user_id=$1::uuid AND property_id=$2::uuid",
        [raceReviewer.id,propertyId],
      );
      const pendingGrantRaceUpload=fetch(base+"/api/passport/import",{
        method:"POST",
        headers:{...reviewerHeaders("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),"X-File-Name":"grant-race.docx","X-Property-Id":propertyId},
        body:new Uint8Array(docx),
      });
      let waitingForGrantLock=false;
      for(let attempt=0;attempt<120;attempt++){
        const waiting=await grantRaceDb.query(
          "SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query ILIKE '%INSERT INTO passport_documents%'",
        );
        if(waiting.rows.length){waitingForGrantLock=true;break;}
        await new Promise(resolve=>setTimeout(resolve,25));
      }
      await grantRaceClient.query("COMMIT");
      const grantRaceUpload=await pendingGrantRaceUpload;
      assert.equal(waitingForGrantLock,true,"passport insert must wait for the in-flight grant revocation lock");
      assert.equal(grantRaceUpload.status,404,await grantRaceUpload.clone().text());
      const rejectedPassport=await grantRaceDb.query(
        "SELECT id FROM passport_documents WHERE original_name='grant-race.docx'",
      );
      assert.equal(rejectedPassport.rowCount,0,"revoked reviewer grant must not persist a passport");
      await new PostgresEmployeeAuthStore(grantRaceDb).grantProperty({
        userId:raceReviewer.id,propertyId,grantedBy:raceAdmin.id,
      });
    }finally{
      await grantRaceClient.query("ROLLBACK").catch(()=>undefined);
      grantRaceClient.release();
      await grantRaceDb.end();
    }

    const deniedUpload=await fetch(base+"/api/passport/import",{
      method:"POST",
      headers:{...reviewerHeaders("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),"X-File-Name":"ungranted.docx","X-Property-Id":ungrantedPropertyId},
      body:new Uint8Array(docx),
    });
    assert.equal(deniedUpload.status,404,"reviewer upload to an ungranted property must be hidden");
    const adminUnassignedUpload=await fetch(base+"/api/passport/import",{
      method:"POST",
      headers:{...authHeaders("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),"X-File-Name":"admin-unassigned.docx","X-Property-Id":ungrantedPropertyId},
      body:new Uint8Array(docx),
    });
    assert.equal(adminUnassignedUpload.status,201,await adminUnassignedUpload.clone().text());
    const ungrantedPassport=await adminUnassignedUpload.json() as {passportId:string;suggestedFields:Record<string,string>};
    const deniedReview=await fetch(base+"/api/passport/review",{
      method:"POST",headers:reviewerHeaders("application/json"),
      body:JSON.stringify({passportId:ungrantedPassport.passportId,confirmedFields:ungrantedPassport.suggestedFields}),
    });
    assert.equal(deniedReview.status,404,"reviewer cannot review a passport belonging to an ungranted property");
    const unknownUpload=await fetch(base+"/api/passport/import",{
      method:"POST",
      headers:{...authHeaders("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),"X-File-Name":"unknown.docx","X-Property-Id":randomUUID()},
      body:new Uint8Array(docx),
    });
    assert.equal(unknownUpload.status,404,"passport upload must reject unknown properties");
    const anonymousUpload=await fetch(base+"/api/passport/import",{
      method:"POST",
      headers:{Origin:base,"Content-Type":"application/octet-stream","X-File-Name":"anonymous.docx","X-Property-Id":propertyId},
      body:new Uint8Array(docx),
    });
    assert.equal(anonymousUpload.status,401,"anonymous passport upload must be rejected");
    const csrfDeniedUpload=await fetch(base+"/api/passport/import",{
      method:"POST",
      headers:{Origin:base,Cookie:reviewerCookie,"Content-Type":"application/octet-stream","X-File-Name":"csrf.docx","X-Property-Id":propertyId},
      body:new Uint8Array(docx),
    });
    assert.equal(csrfDeniedUpload.status,403,"passport upload must require CSRF validation");
    const scopedPassports=await fetch(base+"/api/properties/"+propertyId+"/passports",{headers:{Cookie:reviewerCookie}});
    assert.equal(scopedPassports.status,200,await scopedPassports.clone().text());
    const ungrantedPassports=await fetch(base+"/api/properties/"+ungrantedPropertyId+"/passports",{headers:{Cookie:reviewerCookie}});
    assert.equal(ungrantedPassports.status,404,"reviewer passport list must be property-scoped");
    const passportDetail=await fetch(base+"/api/passports/"+reviewerPassport.passportId,{headers:{Cookie:reviewerCookie}});
    assert.equal(passportDetail.status,200,await passportDetail.clone().text());
    const passportDetailDenied=await fetch(base+"/api/passports/"+reviewerPassport.passportId,{headers:{Cookie:"cs_session=invalid"}});
    assert.equal(passportDetailDenied.status,401,"passport detail must require a valid session");
    const db=new Pool({connectionString:databaseUrl,max:1});
    try{
      const saved=await db.query("SELECT id,property_id,status,storage_key,byte_size,sha256,extracted_fields FROM passport_documents WHERE id=$1",[importedBody.passportId]);
      assert.equal(saved.rowCount,1);
      assert.equal(saved.rows[0].property_id,propertyId,"passport must be bound to the selected existing property at upload");
      assert.equal(saved.rows[0].status,"EXTRACTED");
      assert.equal(Number(saved.rows[0].byte_size),docx.length);
      assert.equal(saved.rows[0].sha256,createHash("sha256").update(docx).digest("hex"));
      const stored=await readFile(join(mediaDir,...String(saved.rows[0].storage_key).split("/")));
      assert.deepEqual(stored,docx);
    }finally{await db.end();}

    const draftPayload={passportId:importedBody.passportId,propertyId,...importedBody.suggestedFields};
    const blocked=await fetch(base+"/api/draft",{method:"POST",headers:authHeaders("application/json"),body:JSON.stringify(draftPayload)});
    assert.equal(blocked.status,409,"draft generation must be blocked before employee review");

    const reviewed=await fetch(base+"/api/passport/review",{method:"POST",headers:authHeaders("application/json"),body:JSON.stringify({passportId:importedBody.passportId,propertyId,confirmedFields:importedBody.suggestedFields})});
    assert.equal(reviewed.status,200,await reviewed.clone().text());
    const reviewBody=await reviewed.json() as {reviewed:boolean};
    assert.equal(reviewBody.reviewed,true);
    const adminAuditDb=new Pool({connectionString:databaseUrl,max:1});
    try {
      const audit=await adminAuditDb.query(
        "SELECT reviewer_user_id::text,property_id::text,decision,reviewed_fields FROM passport_document_reviews WHERE passport_id=$1",
        [importedBody.passportId],
      );
      assert.equal(audit.rows.length,1,"administrator passport review must also be audited");
      const adminUser=await adminAuditDb.query("SELECT id::text FROM content_studio_users WHERE role='admin' AND is_active=true");
      assert.equal(audit.rows[0]?.reviewer_user_id,adminUser.rows[0]?.id);
      assert.equal(audit.rows[0]?.property_id,propertyId);
      assert.equal(audit.rows[0]?.decision,"CONFIRM_EXTRACTED_FIELDS");
      assert.deepEqual(audit.rows[0]?.reviewed_fields,importedBody.suggestedFields);
    } finally { await adminAuditDb.end(); }

    const knowledgeDb=new Pool({connectionString:databaseUrl,max:1});
    try {
      const importedFacts=await knowledgeDb.query(
        "SELECT id,field_key,status FROM property_facts WHERE property_id=$1",
        [propertyId],
      );
      assert.ok(importedFacts.rows.length>0,"reviewed passport fields must be copied into PKP");
      assert.ok(importedFacts.rows.every(row=>row.status==="pending_review"),
        "passport review must not auto-confirm PKP facts");
      const evidence=await knowledgeDb.query(
        "SELECT e.id FROM property_fact_evidence e JOIN property_facts f ON f.id=e.fact_id WHERE f.property_id=$1",
        [propertyId],
      );
      assert.equal(evidence.rows.length,importedFacts.rows.length,
        "each imported passport fact must retain evidence");
    } finally { await knowledgeDb.end(); }

    const photoBytesA=Buffer.from([0xff,0xd8,0xff,0x00,0x01,0x02]);
    const photoBytesB=Buffer.from([0xff,0xd8,0xff,0x03,0x04,0x05]);
    const photos=await fetch(base+"/api/photo-assess",{
      method:"POST",headers:authHeaders("application/json"),
      body:JSON.stringify({propertyId,photos:[
        {name:"synthetic-room-a.jpg",dataUrl:"data:image/jpeg;base64,"+photoBytesA.toString("base64")},
        {name:"synthetic-room-b.jpg",dataUrl:"data:image/jpeg;base64,"+photoBytesB.toString("base64")},
      ]}),
    });
    const photosBody=await photos.json() as {assessments?:Array<{mediaId:string}>;error?:string};
    assert.equal(photos.status,200,photosBody.error);
    assert.equal(photosBody.assessments?.length,2,"the same property can receive its own photo gallery after passport import");
    const firstPhotoId=photosBody.assessments![0]!.mediaId;
    const secondPhotoId=photosBody.assessments![1]!.mediaId;
    const gallery=await fetch(base+"/api/photo-library?propertyId="+propertyId,{headers:{Cookie:reviewerCookie}});
    assert.equal(gallery.status,200,await gallery.clone().text());
    const galleryBody=await gallery.json() as {photos:Array<{id:string;url:string;position:number}>};
    assert.deepEqual(galleryBody.photos.map(photo=>photo.id),[firstPhotoId,secondPhotoId]);
    assert.deepEqual(galleryBody.photos.map(photo=>photo.position),[1,2]);
    const storedPhoto=await fetch(base+galleryBody.photos[0]!.url,{headers:{Cookie:reviewerCookie}});
    assert.equal(storedPhoto.status,200,await storedPhoto.clone().text());
    assert.match(storedPhoto.headers.get("cache-control")??"",/(?:^|,)\s*no-store(?:,|$)/i);
    assert.deepEqual(Buffer.from(await storedPhoto.arrayBuffer()),photoBytesA);
    const reordered=await fetch(base+"/api/photo-reorder",{
      method:"POST",headers:authHeaders("application/json"),
      body:JSON.stringify({propertyId,photoIds:[secondPhotoId,firstPhotoId]}),
    });
    assert.equal(reordered.status,200,await reordered.text());
    const covered=await fetch(base+"/api/photo-cover",{
      method:"POST",headers:authHeaders("application/json"),
      body:JSON.stringify({propertyId,photoId:secondPhotoId}),
    });
    assert.equal(covered.status,200,await covered.text());
    const mediaDb=new Pool({connectionString:databaseUrl,max:1});
    try{
      const media=await mediaDb.query("SELECT id,position,is_cover FROM listing_media WHERE property_id=$1 ORDER BY position",[propertyId]);
      assert.deepEqual(media.rows.map(row=>({id:row.id,position:row.position,is_cover:row.is_cover})),[
        {id:secondPhotoId,position:1,is_cover:true},{id:firstPhotoId,position:2,is_cover:false},
      ]);
    }finally{await mediaDb.end();}
    const removed=await fetch(base+"/api/photo-delete",{
      method:"POST",headers:authHeaders("application/json"),
      body:JSON.stringify({propertyId,photoId:firstPhotoId}),
    });
    assert.equal(removed.status,200,await removed.text());
    const finalGallery=await fetch(base+"/api/photo-library?propertyId="+propertyId,{headers:{Cookie:reviewerCookie}});
    const finalGalleryBody=await finalGallery.json() as {photos:Array<{id:string}>};
    assert.deepEqual(finalGalleryBody.photos.map(photo=>photo.id),[secondPhotoId],
      "passport, PKP and the object's reviewed photo gallery must remain bound to the same property");

    const allowedToProvider=await fetch(base+"/api/draft",{method:"POST",headers:authHeaders("application/json"),body:JSON.stringify(draftPayload)});
    assert.equal(allowedToProvider.status,409,"passport review alone must not bypass the separate PKP fact verification gate");
    const verificationBody=await allowedToProvider.json() as {factVerification?:{eligible:boolean;blockedClaims:Array<{key:string;reasons:string[]}>}};
    assert.equal(verificationBody.factVerification?.eligible,false);
    assert.ok(verificationBody.factVerification?.blockedClaims.length);
    assert.ok(verificationBody.factVerification?.blockedClaims.every(claim=>claim.reasons.includes("not_confirmed")),
      "passport-imported facts must remain blocked until individually confirmed in PKP");

    const changed=await fetch(base+"/api/draft",{method:"POST",headers:authHeaders("application/json"),body:JSON.stringify({...draftPayload,address:"г. Воронеж, другой адрес"})});
    assert.equal(changed.status,409,"changed reviewed facts must invalidate generation");

    const otherProperty=randomUUID();
    const crossObject=await fetch(base+"/api/draft",{method:"POST",headers:authHeaders("application/json"),body:JSON.stringify({...draftPayload,propertyId:otherProperty})});
    assert.equal(crossObject.status,409,"a reviewed passport must not be reusable for another property");
    const secondReview=await fetch(base+"/api/passport/review",{method:"POST",headers:authHeaders("application/json"),body:JSON.stringify({passportId:importedBody.passportId,propertyId:otherProperty,confirmedFields:importedBody.suggestedFields})});
    assert.equal(secondReview.status,200,"client-supplied property IDs are ignored; review uses the persisted passport binding");
    const secondReviewBody=await secondReview.json() as {propertyId:string};
    assert.equal(secondReviewBody.propertyId,propertyId,"review response must expose the server-resolved property binding");
    
    const reviewerFactsResponse=await fetch(base+"/api/pkp/properties/"+propertyId+"/facts",{headers:{Cookie:reviewerCookie}});
    assert.equal(reviewerFactsResponse.status,200,await reviewerFactsResponse.clone().text());
    const reviewerFacts=await reviewerFactsResponse.json() as {facts:Array<{id:string;fieldKey:string;status:string}>};
    assert.ok(reviewerFacts.facts.length>0,"the reviewed passport must populate the employee's PKP panel");
    for(const fact of reviewerFacts.facts.filter(item=>item.status==="pending_review")){
      const confirmation=await fetch(base+"/api/pkp/facts/"+fact.id+"/review",{
        method:"POST",headers:reviewerHeaders("application/json"),
        body:JSON.stringify({decision:"confirm",note:"Сверено с синтетическим паспортом объекта."}),
      });
      assert.equal(confirmation.status,200,await confirmation.clone().text());
    }
    const reviewerDraft=await fetch(base+"/api/draft",{
      method:"POST",
      headers:{...reviewerHeaders("application/json"),"X-Property-ID":propertyId},
      body:JSON.stringify(draftPayload),
    });
    const reviewerDraftBody=await reviewerDraft.json() as {saved?:boolean;variants?:Array<{id:string;angle:string;title:string;description:string;usedFacts:string[]}>;preparationChecklist?:{readyForEmployeeReview:boolean;blockers:string[];checks:{propertyStatus:string;pricePresent:boolean;textPassed:boolean;photoCount:number}}};
    assert.equal(reviewerDraft.status,200,JSON.stringify(reviewerDraftBody));
    assert.equal(reviewerDraftBody.saved,true);
    assert.equal(reviewerDraftBody.variants?.length,3,"the employee must receive three distinct content angles");
    assert.equal(copywriterRequests,1,"draft generation must use the synthetic copywriter endpoint, not the public API");
    assert.ok(reviewerDraftBody.variants?.every(item=>item.title.trim()&&item.description.length>=80));
    assert.ok(reviewerDraftBody.variants?.every(item=>item.usedFacts.length>0),"generated variants must retain references to verified PKP facts");
    assert.ok(reviewerDraftBody.preparationChecklist,"generation must return the preparation checklist");
    assert.equal(reviewerDraftBody.preparationChecklist?.readyForEmployeeReview,false,"missing price and unconfirmed availability must block employee readiness");
    assert.ok(reviewerDraftBody.preparationChecklist?.blockers.includes("price_missing"));
    assert.ok(reviewerDraftBody.preparationChecklist?.blockers.includes("property_availability_not_confirmed"));
    assert.equal(reviewerDraftBody.preparationChecklist?.checks.photoCount,1,"readiness must use the final property gallery after the photo lifecycle");
    assert.equal(reviewerDraftBody.preparationChecklist?.blockers.includes("photos_missing"),false,"the retained cover photo must satisfy the photo-presence check");

    const savedDb=new Pool({connectionString:databaseUrl,max:1});
    try{
      const versions=await savedDb.query("SELECT id::text,title,description,is_selected FROM content_versions WHERE property_id=$1 ORDER BY created_at,id",[propertyId]);
      assert.equal(versions.rows.length,3,"all three generated variants must be persisted");
      const audit=await savedDb.query("SELECT property_id::text,generated_by_user_id::text,passport_id::text,model,input_sha256,generated_version_ids FROM content_generation_audit WHERE property_id=$1",[propertyId]);
      assert.equal(audit.rows.length,1,"generation must append exactly one audit event");
      assert.equal(audit.rows[0]?.property_id,propertyId);
      const reviewerUser=await savedDb.query("SELECT id::text FROM content_studio_users WHERE login_normalized='passport.http.reviewer'");
      assert.equal(audit.rows[0]?.generated_by_user_id,reviewerUser.rows[0]?.id,"audit actor must be the authenticated reviewer");
      assert.equal(audit.rows[0]?.passport_id,importedBody.passportId);
      assert.match(String(audit.rows[0]?.input_sha256),/^[0-9a-f]{64}$/);
      assert.deepEqual(audit.rows[0]?.generated_version_ids,reviewerDraftBody.variants?.map(item=>item.id));
    }finally{await savedDb.end();}

    const firstGenerated=reviewerDraftBody.variants![0]!;
    const edited=await fetch(base+"/api/versions/"+firstGenerated.id,{
      method:"PUT",headers:reviewerHeaders("application/json"),
      body:JSON.stringify({title:"Проверенный заголовок объекта",description:firstGenerated.description+" Дополнительная редактура сотрудника."}),
    });
    assert.equal(edited.status,200,await edited.clone().text());
    const editedBody=await edited.json() as {saved:boolean;versionId:string;historyPreserved:boolean};
    assert.equal(editedBody.saved,true);
    assert.equal(editedBody.historyPreserved,true);
    const selected=await fetch(base+"/api/objects/"+propertyId+"/versions/"+editedBody.versionId+"/select",{
      method:"POST",headers:reviewerHeaders(),
    });
    assert.equal(selected.status,200,await selected.clone().text());
    const selectedDb=new Pool({connectionString:databaseUrl,max:1});
    try{
      const selection=await selectedDb.query("SELECT id::text,is_selected FROM content_versions WHERE property_id=$1 AND is_selected=true",[propertyId]);
      assert.equal(selection.rows.length,1,"exactly one edited version must become the primary version");
      assert.equal(selection.rows[0]?.id,editedBody.versionId);

    }finally{await selectedDb.end();}

    // Verify revoke-vs-write serialization for version edit, version selection and listing assignment.
    const writeRaceDb=new Pool({connectionString:databaseUrl,max:5});
    try{
      const raceUsers=await writeRaceDb.query(
        "SELECT id::text,role FROM content_studio_users WHERE login_normalized IN ('passport.http.admin','passport.http.reviewer')",
      );
      const raceReviewer=String(raceUsers.rows.find(row=>row.role==="reviewer")?.id??"");
      const raceAdmin=String(raceUsers.rows.find(row=>row.role==="admin")?.id??"");
      assert.match(raceReviewer,/^[0-9a-f-]{36}$/i);
      assert.match(raceAdmin,/^[0-9a-f-]{36}$/i);
      const contentStore=new PostgresContentStudioStore(writeRaceDb as any);
      const assignmentStore=new PostgresListingContentAssignmentStore(writeRaceDb as any);

      async function revokeDuringWrite<T>(operation:()=>Promise<T>):Promise<{value:T}|{error:unknown}>{
        const revoker=await writeRaceDb.connect();
        let operationPromise:Promise<{value:T}|{error:unknown}>|undefined;
        try{
          await revoker.query("BEGIN");
          await revoker.query(
            "DELETE FROM content_studio_property_grants WHERE user_id=$1::uuid AND property_id=$2::uuid",
            [raceReviewer,propertyId],
          );
          operationPromise=operation().then(value=>({value}),error=>({error}));
          let waitingForGrant=false;
          for(let attempt=0;attempt<120;attempt++){
            const waiting=await writeRaceDb.query(
              "SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query ILIKE '%content_studio_property_grants%'",
            );
            if(waiting.rows.length){waitingForGrant=true;break;}
            await new Promise(resolve=>setTimeout(resolve,25));
          }
          await revoker.query("COMMIT");
          const outcome=await operationPromise;
          assert.equal(waitingForGrant,true,"write operation must wait on the uncommitted grant revocation");
          return outcome;
        }catch(error){
          await revoker.query("ROLLBACK").catch(()=>undefined);
          throw error;
        }finally{revoker.release();}
      }

      const versionsBefore=await writeRaceDb.query(
        "SELECT count(*)::int AS count FROM content_versions WHERE property_id=$1",
        [propertyId],
      );
      const editOutcome=await revokeDuringWrite(()=>contentStore.updateVersion(
        firstGenerated.id,"Заголовок после revoke","Описание после revoke",raceReviewer,
      ));
      assert.ok("value" in editOutcome);
      assert.equal(editOutcome.value,undefined,"version edit must fail after the grant is revoked");
      const versionsAfter=await writeRaceDb.query(
        "SELECT count(*)::int AS count FROM content_versions WHERE property_id=$1",
        [propertyId],
      );
      assert.equal(versionsAfter.rows[0]?.count,versionsBefore.rows[0]?.count,
        "revoked access must not create an edited version");

      await new PostgresEmployeeAuthStore(writeRaceDb).grantProperty({
        userId:raceReviewer,propertyId,grantedBy:raceAdmin,
      });
      const selectOutcome=await revokeDuringWrite(()=>contentStore.selectVersion(
        propertyId,firstGenerated.id,raceReviewer,
      ));
      assert.ok("value" in selectOutcome);
      assert.equal(selectOutcome.value,false,"version selection must fail after the grant is revoked");
      const selectedAfterRevoke=await writeRaceDb.query(
        "SELECT id::text FROM content_versions WHERE property_id=$1 AND is_selected=true",
        [propertyId],
      );
      assert.deepEqual(selectedAfterRevoke.rows.map(row=>row.id),[editedBody.versionId],
        "revoked access must not change the selected version");

      await new PostgresEmployeeAuthStore(writeRaceDb).grantProperty({
        userId:raceReviewer,propertyId,grantedBy:raceAdmin,
      });
      const listingId=randomUUID();
      await writeRaceDb.query(
        "INSERT INTO listings(id,property_id,platform,external_item_id,state,autonomy_level) VALUES($1,$2,'avito',$3,'DRAFT','L0')",
        [listingId,propertyId,"grant-race-"+listingId],
      );
      const assignmentOutcome=await revokeDuringWrite(()=>assignmentStore.assignVersion({
        propertyId,listingId,contentVersionId:firstGenerated.id,
        assignedAt:new Date().toISOString(),actorUserId:raceReviewer,
      }));
      assert.ok("error" in assignmentOutcome,"listing assignment must fail after the grant is revoked");
      assert.match(String(assignmentOutcome.error),/Доступ к объекту отозван или не выдан/);
      const assignmentsAfterRevoke=await writeRaceDb.query(
        "SELECT id FROM listing_content_assignments WHERE listing_id=$1",
        [listingId],
      );
      assert.equal(assignmentsAfterRevoke.rowCount,0,"revoked access must not create a listing assignment");
      await new PostgresEmployeeAuthStore(writeRaceDb).grantProperty({
        userId:raceReviewer,propertyId,grantedBy:raceAdmin,
      });

      // Final draft persistence is the post-LLM boundary: revocation must win
      // if it commits before the short save transaction acquires the grant lock.
      const finalVersionId=randomUUID();
      const saveOutcome=await revokeDuringWrite(()=>contentStore.saveDraft(
        {
          id:propertyId,propertyType:"apartment",status:"AVAILABLE",
          features:[],advantages:[],disadvantages:[],infrastructureFacts:[],
          transportFacts:[],targetAudiences:[],provenance:{},
          createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),
        },
        [{
          id:finalVersionId,propertyId,title:"Не должен сохраниться",description:"Тест гонки отзыва доступа",
          sellingPoints:[],claims:[],complianceStatus:"REVIEW",createdAt:new Date().toISOString(),
        }],
        {},
        {
          generatedByUserId:raceReviewer,
          passportId:reviewerPassport.passportId,
          reviewedPassportFields:reviewerPassport.suggestedFields,
          verifiedFacts:[],
          strictExistingProperty:true,
          model:"test-model",
          inputSha256:"f".repeat(64),
          generatedVersionIds:[finalVersionId],
        },
      ));
      assert.ok("error" in saveOutcome,"final draft save must fail after the grant is revoked");
      assert.match(String(saveOutcome.error),/current property grant is missing/);
      const rejectedVersion=await writeRaceDb.query(
        "SELECT id FROM content_versions WHERE id=$1",
        [finalVersionId],
      );
      assert.equal(rejectedVersion.rowCount,0,"revoked access must prevent final draft persistence");
      await new PostgresEmployeeAuthStore(writeRaceDb).grantProperty({
        userId:raceReviewer,propertyId,grantedBy:raceAdmin,
      });

      // The final draft write happens after the model call. An in-flight revoke
      // must serialize against its fresh authorization check and prevent all inserts.
      const reviewedPassport=await writeRaceDb.query(
        "SELECT reviewed_fields FROM passport_documents WHERE id=$1 AND property_id=$2 AND status='REVIEWED'",
        [importedBody.passportId,propertyId],
      );
      assert.equal(reviewedPassport.rowCount,1);
      const saveVersionId=randomUUID();
      const saveClient=await writeRaceDb.connect();
      try{
        await saveClient.query("BEGIN");
        await saveClient.query(
          "DELETE FROM content_studio_property_grants WHERE user_id=$1::uuid AND property_id=$2::uuid",
          [raceReviewer,propertyId],
        );
        const finalSave=contentStore.saveDraft(
          {
            id:propertyId,propertyType:"apartment",status:"AVAILABLE",
            features:[],advantages:[],disadvantages:[],infrastructureFacts:[],
            transportFacts:[],targetAudiences:[],provenance:{},
            createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),
          },
          [{
            id:saveVersionId,propertyId,title:"Не должен сохраниться после отзыва доступа",
            description:"Проверка гонки отзыва доступа перед финальной записью черновика.",
            sellingPoints:[],claims:[],complianceStatus:"REVIEW",createdAt:new Date().toISOString(),
          }],
          {},
          {
            generatedByUserId:raceReviewer,
            passportId:importedBody.passportId,
            reviewedPassportFields:reviewedPassport.rows[0]!.reviewed_fields as Record<string,unknown>,
            verifiedFacts:[],
            strictExistingProperty:true,
            model:"grant-revocation-race-test",
            inputSha256:"f".repeat(64),
            generatedVersionIds:[saveVersionId],
          },
        ).then(value=>({value}),error=>({error}));
        let saveWaitingForGrant=false;
        for(let attempt=0;attempt<120;attempt++){
          const waiting=await writeRaceDb.query(
            "SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query ILIKE '%content_studio_property_grants%'",
          );
          if(waiting.rows.length){saveWaitingForGrant=true;break;}
          await new Promise(resolve=>setTimeout(resolve,25));
        }
        await saveClient.query("COMMIT");
        const saveOutcome=await finalSave;
        assert.equal(saveWaitingForGrant,true,"final draft save must wait for the in-flight property grant revocation");
        assert.ok("error" in saveOutcome,"final draft save must fail after the grant is revoked");
        assert.match(String(saveOutcome.error),/current property grant is missing/);
        const persisted=await writeRaceDb.query("SELECT id FROM content_versions WHERE id=$1",[saveVersionId]);
        assert.equal(persisted.rowCount,0,"revoked access must prevent final draft persistence");
      }catch(error){
        await saveClient.query("ROLLBACK").catch(()=>undefined);
        throw error;
      }finally{saveClient.release();}
      await new PostgresEmployeeAuthStore(writeRaceDb).grantProperty({
        userId:raceReviewer,propertyId,grantedBy:raceAdmin,
      });
    }finally{await writeRaceDb.end();}

    // Combined PostgreSQL + shared-generator acceptance for 100 synthetic objects.
    // The test fixtures are pre-reviewed only to exercise the downstream worker;
    // production facts still require the normal passport and PKP review workflow.
    const batchDb=new Pool({connectionString:databaseUrl,max:5});
    try{
      const reviewer=await batchDb.query(
        "SELECT id::text FROM content_studio_users WHERE login_normalized='passport.http.reviewer'",
      );
      const reviewerId=String(reviewer.rows[0]?.id??"");
      assert.match(reviewerId,/^[0-9a-f-]{36}$/i);
      const admin=await batchDb.query("SELECT id::text FROM content_studio_users WHERE role='admin' AND is_active=true");
      const adminId=String(admin.rows[0]?.id??"");
      assert.match(adminId,/^[0-9a-f-]{36}$/i);
      const identities=new Map<string,{propertyId:string;passportId:string}>();
      const items:BulkPreparationItem[]=[];
      for(let index=0;index<100;index++){
        const sourceId="pg-preparation-"+String(index+1).padStart(3,"0");
        const fixturePropertyId=randomUUID();
        const fixturePassportId=randomUUID();
        const itemId=randomUUID();
        const reviewedFields={area:"42"};
        await batchDb.query(
          "INSERT INTO properties(id,property_type,status) VALUES($1,'apartment','AVAILABLE')",
          [fixturePropertyId],
        );
        await batchDb.query(
          "INSERT INTO content_studio_property_grants(user_id,property_id,granted_by) VALUES($1,$2,$3)",
          [reviewerId,fixturePropertyId,adminId],
        );
        await batchDb.query(
          "INSERT INTO passport_documents(id,property_id,original_name,mime_type,byte_size,sha256,storage_key,extracted_text,extracted_fields,parser_version,status,reviewed_at,reviewed_fields) VALUES($1,$2,$3,'application/vnd.openxmlformats-officedocument.wordprocessingml.document',128,$4,$5,'Площадь: 42 м²',$6::jsonb,'synthetic-acceptance','REVIEWED',now(),$6::jsonb)",
          [fixturePassportId,fixturePropertyId,sourceId+".docx","a".repeat(64),"synthetic/"+fixturePassportId+".docx",JSON.stringify(reviewedFields)],
        );
        const fact=await batchDb.query(
          "INSERT INTO property_facts(property_id,scope,field_key,value,normalized_value,status,verified_at) VALUES($1,'unit','area',to_jsonb('42'::text),'42','confirmed',now()) RETURNING id::text",
          [fixturePropertyId],
        );
        await batchDb.query(
          "INSERT INTO property_fact_evidence(fact_id,source_url,excerpt,observed_at,evidence_role) VALUES($1,$2,'Синтетический проверенный паспорт',now(),'supports')",
          [fact.rows[0]!.id,"passport-document:"+fixturePassportId],
        );
        await batchDb.query(
          "INSERT INTO property_fact_reviews(fact_id,reviewer_id,decision,resulting_status,review_note,reviewer_user_id) VALUES($1,$2,'confirm','confirmed','Synthetic pre-reviewed fixture',$3::uuid)",
          [fact.rows[0]!.id,reviewerId,reviewerId],
        );
        await batchDb.query(
          "INSERT INTO passport_document_reviews(passport_id,property_id,reviewer_user_id,decision,reviewed_fields) VALUES($1,$2,$3,'CONFIRM_EXTRACTED_FIELDS',$4::jsonb)",
          [fixturePassportId,fixturePropertyId,reviewerId,JSON.stringify(reviewedFields)],
        );
        identities.set(sourceId,{propertyId:fixturePropertyId,passportId:fixturePassportId});
        items.push({
          id:itemId,sequenceNo:index+1,rowNumber:index+2,sourceId,sourceNamespace:"agency-export",mappingSnapshotVerified:true,action:"CREATE",
          sourceStatus:"NEEDS_REVIEW",mappingStatus:"APPLIED",
          mappedFields:{sourceId,propertyType:"apartment",areaM2:42,status:"AVAILABLE"},
          fieldProvenance:{areaM2:{sourceColumn:"area",rawValue:"42",reviewStatus:"UNVERIFIED_SOURCE_VALUE"}},
          mappingIssues:[],mappingSnapshotSha256:"b".repeat(64),attempts:0,
        });
      }
      const batchId=randomUUID();
      const mappingTemplateId=randomUUID();
      const mappingHeaders=["source_id","property_type","area"];
      const mappingHeaderFingerprint="a".repeat(64);
      const mappingSnapshotSha256="b".repeat(64);
      const mappingTemplateSha256="c".repeat(64);
      const mappingDefinition={
        templateId:"synthetic-preparation",templateVersion:1,sourceNamespace:"agency-export",
        headerFingerprint:mappingHeaderFingerprint,rules:[],requiredFields:["sourceId"],
      };
      await batchDb.query(
        `INSERT INTO bulk_publication_mapping_templates
          (id,owner_user_id,template_key,template_version,name,source_namespace,header_fingerprint,
           source_headers,mapping_definition,definition_sha256,created_by_user_id)
         VALUES($1::uuid,$2::uuid,'synthetic-preparation',1,'Synthetic preparation','agency-export',$3,
                $4::jsonb,$5::jsonb,$6,$2::uuid)`,
        [mappingTemplateId,reviewerId,mappingHeaderFingerprint,JSON.stringify(mappingHeaders),
         JSON.stringify(mappingDefinition),mappingTemplateSha256],
      );
      await batchDb.query(
        `INSERT INTO bulk_publication_batches
          (id,created_by_user_id,idempotency_key,source_file_name,source_format,source_sha256,batch_fingerprint,
           status,total_items,action_counts,chunk_size,next_sequence,mapping_status,mapping_next_sequence)
         VALUES($1,$2,'synthetic-postgres-preparation-100','synthetic-100.csv','CSV',$3,$4,
                'COMPLETED',100,$5::jsonb,25,101,'COMPLETED',101)`,
        [batchId,reviewerId,"c".repeat(64),"d".repeat(64),JSON.stringify({CREATE:100,UPDATE_CANDIDATE:0,NOOP:0,CONFLICT:0})],
      );
      await batchDb.query(
        `INSERT INTO bulk_publication_batch_mapping_snapshots
          (batch_id,owner_user_id,template_id,template_version,source_header_fingerprint,source_headers,
           mapping_definition,template_definition_sha256,snapshot_sha256,created_by_user_id)
         VALUES($1::uuid,$2::uuid,$3::uuid,1,$4,$5::jsonb,$6::jsonb,$7,$8,$2::uuid)`,
        [batchId,reviewerId,mappingTemplateId,mappingHeaderFingerprint,JSON.stringify(mappingHeaders),
         JSON.stringify(mappingDefinition),mappingTemplateSha256,mappingSnapshotSha256],
      );
      for(const item of items){
        await batchDb.query(
          `INSERT INTO bulk_publication_batch_items
            (id,batch_id,sequence_no,row_number,source_id,content_hash,action,status,value_payload,
             mapping_status,mapped_payload,field_provenance,mapping_issues,mapping_snapshot_sha256)
           VALUES($1,$2,$3,$4,$5,$6,'CREATE','NEEDS_REVIEW',$7::jsonb,
                  'APPLIED',$8::jsonb,$9::jsonb,'[]'::jsonb,$10)`,
          [item.id,batchId,item.sequenceNo,item.rowNumber,item.sourceId,"e".repeat(64),
           JSON.stringify({sourceId:item.sourceId}),JSON.stringify(item.mappedFields),
           JSON.stringify(item.fieldProvenance),mappingSnapshotSha256],
        );
      }
      const contentStore=new PostgresContentStudioStore(batchDb);
      const preparationStore=new PostgresBulkPublicationPreparationStore(batchDb);
      assert.equal(await preparationStore.queuePreparation(batchId,reviewerId),true);
      let batchModelCalls=0;
      const processor=createReviewedDraftBatchItemProcessor({
        db:batchDb,
        contentStore,
        modelFactory:()=>({
          generate:async({requiredAngles})=>{
            batchModelCalls++;
            const description="Площадь квартиры составляет 42 м². Характеристика подтверждена документами объекта. Чтобы получить подробную информацию и согласовать просмотр, свяжитесь с нашим специалистом.";
            return requiredAngles.map((angle,index)=>({
              angle,title:["Квартира с подтверждённой площадью","Проверенная квартира для просмотра","Квартира — основные характеристики"][index]!,
              description:description+(index===1?" Ответим на вопросы по объекту.":index===2?" Расскажем об условиях просмотра.":""),
              usedFactKeys:["areaM2"],
            }));
          },
        }),
        apiKeyConfigured:true,
        modelName:"synthetic-bulk-acceptance",
        identityResolver:{
          resolve:async(_sourceNamespace,sourceId)=>identities.get(sourceId),
        },
        identityBinder:{
          bind:async(context,identity,sourceIdentity)=>preparationStore.bindResolvedIdentity(context,identity,sourceIdentity),
        },
      });
      const workerResult=await runBulkPreparationWorkerOnce(
        preparationStore,processor,{batchLimit:1,maxChunks:4,chunkSize:25},
      );
      assert.equal(workerResult.processedChunks,4);
      assert.equal(workerResult.processedItems,100);
      assert.equal(workerResult.generatedItems,100);
      assert.equal(workerResult.completedBatches,1);
      assert.equal(workerResult.remainingWork,false);
      const progress=await preparationStore.getProgress(batchId,reviewerId);
      assert.equal(progress?.status,"COMPLETED");
      assert.equal(progress?.totalItems,100);
      assert.deepEqual(progress?.counts,{GENERATED_NEEDS_REVIEW:100});
      assert.equal(batchModelCalls,100,"the shared generator must be called once for each object");
      const idempotencyPrefix="bulk-preparation:"+batchId+":";
      const audit=await batchDb.query(
        "SELECT COUNT(*)::int AS count,COUNT(DISTINCT idempotency_key)::int AS unique_keys FROM content_generation_audit WHERE idempotency_key LIKE $1",
        [idempotencyPrefix+"%"],
      );
      assert.equal(audit.rows[0]?.count,100,"each object must persist one idempotent generation audit");
      assert.equal(audit.rows[0]?.unique_keys,100);
      // Count generated variants by the idempotency audit's property set.
      const generatedVersions=await batchDb.query(
        "SELECT COUNT(*)::int AS count,COUNT(DISTINCT property_id)::int AS properties FROM content_versions WHERE property_id IN (SELECT property_id FROM content_generation_audit WHERE idempotency_key LIKE $1)",
        [idempotencyPrefix+"%"],
      );
      assert.equal(generatedVersions.rows[0]?.count,300,"three content variants must be persisted for each object");
      assert.equal(generatedVersions.rows[0]?.properties,100);
      const retryAudits=await batchDb.query(
        "SELECT idempotency_key,input_sha256,property_id::text AS property_id,passport_id::text AS passport_id FROM content_generation_audit WHERE idempotency_key LIKE $1 ORDER BY idempotency_key",
        [idempotencyPrefix+"%"],
      );
      const retry=await Promise.all(retryAudits.rows.map(async row=>{
        const passport=await batchDb.query("SELECT reviewed_fields FROM passport_documents WHERE id=$1",[row.passport_id]);
        return contentStore.findIdempotentDraft!({
          idempotencyKey:String(row.idempotency_key),inputSha256:String(row.input_sha256),
          generatedByUserId:reviewerId,propertyId:String(row.property_id),passportId:String(row.passport_id),
          reviewedPassportFields:passport.rows[0]!.reviewed_fields as Record<string,unknown>,verifiedFacts:[],
        });
      }));
      assert.equal(retry.length,100);
      assert.ok(retry.every(result=>result !== undefined));
      assert.equal(batchModelCalls,100,"idempotent lookup must reuse persisted results without another model call");
      const afterRetry=await batchDb.query(
        "SELECT COUNT(*)::int AS audits FROM content_generation_audit WHERE idempotency_key LIKE $1",
        [idempotencyPrefix+"%"],
      );
      assert.equal(afterRetry.rows[0]?.audits,100,"retry must not duplicate generation audit rows");

      const firstItem=items[0]!;
      const firstIdentity=identities.get(firstItem.sourceId!)!;
      const idempotencyKey=idempotencyPrefix+firstItem.id;
      const canonicalAudit=await batchDb.query(
        "SELECT model,input_sha256,generated_version_ids,result_payload FROM content_generation_audit WHERE idempotency_key=$1",
        [idempotencyKey],
      );
      const canonicalRow=canonicalAudit.rows[0]!;
      const canonicalPayload=canonicalRow.result_payload as Record<string,any>;
      const canonicalVersionIds=canonicalRow.generated_version_ids as string[];
      const reviewedPassport=await batchDb.query(
        "SELECT reviewed_fields FROM passport_documents WHERE id=$1",
        [firstIdentity.passportId],
      );
      const reviewedPassportFields=reviewedPassport.rows[0]!.reviewed_fields as Record<string,unknown>;
      const canonicalProperty={id:firstIdentity.propertyId,propertyType:"apartment"} as any;
      const canonicalVersions=canonicalVersionIds.map(id=>({id,propertyId:firstIdentity.propertyId})) as any[];

      await assert.rejects(
        contentStore.saveDraft(canonicalProperty,canonicalVersions,{},{
          generatedByUserId:reviewerId,passportId:firstIdentity.passportId,
          model:String(canonicalRow.model),inputSha256:String(canonicalRow.input_sha256),
          generatedVersionIds:canonicalVersionIds,idempotencyKey,
          resultPayload:{...canonicalPayload,note:"tampered result payload"} as any,
          reviewedPassportFields,verifiedFacts:[],strictExistingProperty:true,
        }),
        /conflicts with actor, property, passport, ordered versions or canonical result payload/,
      );
      const reversedVersionIds=[...canonicalVersionIds].reverse();
      await assert.rejects(
        contentStore.saveDraft(canonicalProperty,reversedVersionIds.map(id=>({id,propertyId:firstIdentity.propertyId})) as any[],{},{
          generatedByUserId:reviewerId,passportId:firstIdentity.passportId,
          model:String(canonicalRow.model),inputSha256:String(canonicalRow.input_sha256),
          generatedVersionIds:reversedVersionIds,idempotencyKey,
          resultPayload:{...canonicalPayload,variants:[...canonicalPayload.variants].reverse()} as any,
          reviewedPassportFields,verifiedFacts:[],strictExistingProperty:true,
        }),
        /conflicts with actor, property, passport, ordered versions or canonical result payload/,
      );

    }finally{await batchDb.end();}

    if(process.env.RUN_BROWSER_ACCEPTANCE === "1") {
    // Real-browser acceptance: repeat the employee workflow through the rendered UI,
    // using only synthetic properties, a local synthetic model endpoint and isolated PostgreSQL.
    const browserPropertyId=randomUUID();
    const browserSecondPropertyId=randomUUID();
    const browserUnassignedPropertyId=randomUUID();
    const browserSetup=new Pool({connectionString:databaseUrl,max:1});
    try{
      await browserSetup.query(
        "INSERT INTO properties(id,complex_name,address) VALUES ($1,$2,$3),($4,$5,$6),($7,$8,$9)",
        [
          browserPropertyId,"Клубный дом «Тестовый»","г. Воронеж, ул. Тестовая, д. 10",
          browserSecondPropertyId,"Второй синтетический объект","г. Воронеж, ул. Вторая, д. 20",
          browserUnassignedPropertyId,"Объект без доступа","г. Воронеж, ул. Закрытая, д. 30",
        ],
      );
      const authStore=new PostgresEmployeeAuthStore(browserSetup);
      const users=await authStore.listUsers();
      const adminUser=users.find(user=>user.role==="admin");
      const reviewerUser=users.find(user=>user.login==="passport.http.reviewer");
      assert.ok(adminUser&&reviewerUser);
      await authStore.grantProperty({userId:reviewerUser.id,propertyId:browserPropertyId,grantedBy:adminUser.id});
      await authStore.grantProperty({userId:reviewerUser.id,propertyId:browserSecondPropertyId,grantedBy:adminUser.id});
    }finally{await browserSetup.end();}

    browser=await chromium.launch({headless:true});
    const page=await browser.newPage();
    const browserErrors:string[]=[];
    const browserHttpFailures:Array<{status:number;method:string;url:string}>=[];
    let browserAuthenticated=false;
    page.on("response",response=>{
      if(browserAuthenticated&&response.status()>=400){
        browserHttpFailures.push({
          status:response.status(),
          method:response.request().method(),
          url:response.url(),
        });
      }
    });
    page.on("pageerror",error=>browserErrors.push("pageerror: "+error.message));
    // The unauthenticated landing page intentionally probes protected endpoints and receives 401.
    // Start collecting console errors after successful reviewer login; keep uncaught JS errors visible throughout.
    page.on("console",message=>{
      if(browserAuthenticated&&message.type()==="error")browserErrors.push("console: "+message.text());
    });
    await page.goto(base,{waitUntil:"domcontentloaded"});
    await page.locator("#auth-login").fill("passport.http.reviewer");
    await page.locator("#auth-password").fill("passport-http-reviewer-password-2026");
    await page.locator("#auth-login-form button[type=submit]").click();
    await page.locator("#auth-current").waitFor({state:"visible"});
    browserAuthenticated=true;

    // Real-browser bulk intake journey: upload, map, queue, and verify persisted mapping.
    const bulkCsv=Buffer.from("object_id,area\nbulk-browser-001,42\n","utf8");
    await page.locator("#bulk-source-id-column").fill("object_id");
    await page.locator("#bulk-import-file").setInputFiles({
      name:"browser-synthetic-bulk.csv",mimeType:"text/csv",buffer:bulkCsv,
    });
    const bulkImportResponsePromise=page.waitForResponse(response=>(
      new URL(response.url()).pathname==="/api/bulk-publication/batches/import"
    ));
    await page.locator("#bulk-import-submit").click();
    const bulkImportResponse=await bulkImportResponsePromise;
    const bulkImportBody=await bulkImportResponse.json();
    assert.equal(bulkImportResponse.status(),201,
      "browser bulk import failed: "+JSON.stringify(bulkImportBody));
    const bulkBatchId=String(bulkImportBody.batchId);
    assert.match(bulkBatchId,/^[0-9a-f-]{36}$/i);

    const bulkMappingEditor=page.locator("#bulk-mapping-editor");
    await bulkMappingEditor.locator('input[placeholder^="Название шаблона"]').fill("Browser synthetic mapping");
    await bulkMappingEditor.locator('input[placeholder^="Namespace из реестра"]').fill("browser_synthetic_v1");
    await bulkMappingEditor.locator('select[data-source-column="object_id"]').selectOption("sourceId");
    await bulkMappingEditor.locator('select[data-source-column="area"]').selectOption("areaM2");
    await bulkMappingEditor.getByRole("button",{name:"Сохранить сопоставление и прикрепить к пакету"}).click();
    await bulkMappingEditor.getByText(/К пакету уже прикреплён неизменяемый снимок сопоставления/).waitFor({state:"visible"});

    await page.locator("#bulk-refresh").click();
    const queueBulkButton=page.getByRole("button",{name:"Поставить в очередь офлайн-проверки"});
    await queueBulkButton.waitFor({state:"visible"});
    await queueBulkButton.click();
    await page.waitForFunction(async(batchId)=>{
      const response=await fetch("/api/bulk-publication/batches/"+batchId+"?afterSequence=0&limit=100",{credentials:"same-origin"});
      if(!response.ok)return false;
      const result=await response.json();
      return result.batch?.status==="COMPLETED"&&result.batch?.mappingStatus==="COMPLETED";
    },bulkBatchId,{timeout:30000});
    await page.locator("#bulk-refresh").click();
    await page.waitForFunction(()=>(
      (document.querySelector("#bulk-batch-detail")?.textContent||"").includes("Сопоставление: завершено") &&
      (document.querySelector("#bulk-batch-detail")?.textContent||"").includes("passport_link_required")
    ));
    const bulkDetailResponse=await page.evaluate(async(batchId)=>{
      const response=await fetch("/api/bulk-publication/batches/"+batchId+"?afterSequence=0&limit=100",{credentials:"same-origin"});
      return await response.json();
    },bulkBatchId);
    assert.equal(bulkDetailResponse.items?.[0]?.mappedFields?.areaM2,42,
      "bulk mapping must persist the converted area: "+JSON.stringify(bulkDetailResponse.items?.[0]));
    const bulkDetailText=await page.locator("#bulk-batch-detail").textContent()??"";
    assert.match(bulkDetailText,/После сопоставления/,
      "bulk browser UI must display mapped values and their source provenance: "+bulkDetailText);
    assert.equal(await page.locator("#bulk-batch-detail").getByRole("button",{name:/Запустить подготовку черновиков/}).count(),1,
      "a completed mapped batch must expose the separate draft-preparation action");

    await page.waitForFunction((id)=>(
      Array.from((document.querySelector("#passport-property-select") as HTMLSelectElement|null)?.options??[])
        .some(option=>option.value===id)
    ),browserPropertyId);
    await page.locator("#passport-property-select").selectOption(browserPropertyId);
    await page.waitForFunction((id)=>(
      (document.querySelector('#property-form [name="propertyId"]') as HTMLInputElement|null)?.value===id
    ),browserPropertyId);

    const browserDocx=createSyntheticPassportDocx([
      ["Название проекта","Клубный дом «Тестовый»","Подтверждено"],
      ["Адрес","г. Воронеж, ул. Тестовая, д. 10","Подтверждено"],
      ["Город","Воронеж","Подтверждено"],
      ["Район","Центральный","Подтверждено"],
      ["Комнатность","1","Подтверждено"],
      ["Общая площадь","34.8","Подтверждено"],
      ["Цена","7395000","Подтверждено"],
      ["Этаж","8","Подтверждено"],
      ["Этажность","25","Подтверждено"],
    ]);
    await page.locator("#passport-file").setInputFiles({
      name:"browser-synthetic-passport.docx",
      mimeType:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      buffer:browserDocx,
    });
    await page.locator("#import-passport").click();
    await page.waitForFunction(()=>(
      document.querySelector("#passport-notice")?.textContent?.includes("Текст извлечён")===true
    ));
    await page.locator('#property-form [name="city"]').fill("Воронеж");
    await page.locator('#property-form [name="rooms"]').fill("1");
    await page.locator('#property-form [name="area"]').fill("34.8");
    await page.locator('#property-form [name="price"]').fill("7395000");
    await page.locator('#property-form [name="floor"]').fill("8");
    await page.locator('#property-form [name="floorsTotal"]').fill("25");
    await page.locator('#property-form [name="status"]').selectOption("AVAILABLE");
    const passportChecks=page.locator("#passport-review-list input[data-passport-key]");
    const passportCheckCount=await passportChecks.count();
    assert.equal(passportCheckCount,9,"browser passport parser must extract every fact later used in the draft");
    for(let index=0;index<passportCheckCount;index++) await passportChecks.nth(index).check();
    await page.locator("#generate").click();
    await page.waitForFunction(()=>(
      document.querySelectorAll("#pkp-facts-list article").length>0 &&
      (document.querySelector("#notice")?.textContent||"").includes("подтвердите или отклоните")
    ),undefined,{timeout:60000});

    let pendingFacts=page.locator("#pkp-facts-list article").filter({hasText:"pending_review"});
    let pendingCount=await pendingFacts.count();
    assert.ok(pendingCount>0,"passport review must import facts into PKP as pending, not confirmed");
    while(pendingCount>0){
      const pendingCard=pendingFacts.first();
      await pendingCard.locator("textarea").fill("Сверено с синтетическим паспортом в браузерном acceptance.");
      await pendingCard.getByRole("button",{name:"Подтвердить",exact:true}).click();
      await page.waitForFunction((previousCount)=>(
        Array.from(document.querySelectorAll("#pkp-facts-list article"))
          .filter(card=>card.textContent?.includes("pending_review")).length < previousCount
      ),pendingCount);
      pendingFacts=page.locator("#pkp-facts-list article").filter({hasText:"pending_review"});
      pendingCount=await pendingFacts.count();
    }
    const draftResponsePromise=page.waitForResponse(response=>(
      new URL(response.url()).pathname==="/api/draft"
    ));
    await page.locator("#generate").click();
    const draftResponse=await draftResponsePromise;
    const draftResponseBody=await draftResponse.json();
    assert.equal(draftResponse.status(),200,
      "browser draft endpoint must accept only reviewed facts: "+JSON.stringify(draftResponseBody));
    await page.locator("#cards .result").nth(2).waitFor({state:"visible",timeout:30000});
    assert.equal(await page.locator("#cards .result").count(),3,"browser UI must render all three generated approaches");

    const firstResult=page.locator("#cards .result").first();
    await firstResult.locator('input[aria-label="Заголовок"]').fill("Синтетическая квартира — проверенный заголовок");
    await firstResult.locator('textarea[aria-label="Описание"]').fill(
      "Подтверждённые характеристики синтетического объекта. Сотрудник проверил сведения по документу и может уточнить детали перед просмотром.",
    );
    await firstResult.locator("button[data-save]").click();
    await firstResult.locator("button[data-save]").filter({hasText:"Сохранено новой версией"}).waitFor({state:"visible"});
    await firstResult.locator("button[data-select-primary]").click();
    await firstResult.locator("button[data-select-primary]").filter({hasText:"Основной вариант выбран"}).waitFor({state:"visible"});

    await page.locator("#saved-history > summary").click();
    await page.locator("#saved-objects").selectOption(browserPropertyId);
    await page.locator("#load-history").click();
    await page.locator("#compare-panel").waitFor({state:"visible"});
    await page.locator("#compare-a").selectOption({index:0});
    await page.locator("#compare-b").selectOption({index:1});
    await page.locator("#compare-now").click();
    await page.locator("#compare-output article").nth(1).waitFor({state:"visible"});
    assert.equal(await page.locator("#compare-output article").count(),2,
      "employee must be able to compare saved titles and descriptions in the browser");

    // Photo mutations are intentionally admin-only. Keep the reviewer workflow
    // above unchanged and exercise upload/reorder/cover/delete in a separate admin session.
    const adminPage=await browser.newPage();
    const adminBrowserErrors:string[]=[];
    let adminBrowserAuthenticated=false;
    adminPage.on("pageerror",error=>adminBrowserErrors.push("pageerror: "+error.message));
    // The unauthenticated landing page intentionally probes protected endpoints and receives 401.
    // Start collecting console errors after successful admin login; keep uncaught JS errors visible throughout.
    adminPage.on("console",message=>{
      if(adminBrowserAuthenticated&&message.type()==="error")adminBrowserErrors.push("console: "+message.text());
    });
    await adminPage.goto(base,{waitUntil:"domcontentloaded"});
    await adminPage.locator("#auth-login").fill("passport.http.admin");
    await adminPage.locator("#auth-password").fill("passport-http-admin-password-2026");
    await adminPage.locator("#auth-login-form button[type=submit]").click();
    await adminPage.locator("#auth-current").waitFor({state:"visible"});
    adminBrowserAuthenticated=true;
    await adminPage.waitForFunction((id)=>(
      Array.from((document.querySelector("#passport-property-select") as HTMLSelectElement|null)?.options??[])
        .some(option=>option.value===id)
    ),browserPropertyId);
    await adminPage.locator("#passport-property-select").selectOption(browserPropertyId);
    await adminPage.waitForFunction((id)=>(
      (document.querySelector('#property-form [name="propertyId"]') as HTMLInputElement|null)?.value===id
    ),browserPropertyId);

    const tinyPng=Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/r9sAAAAASUVORK5CYII=",
      "base64",
    );
    const initialGalleryStatus=await adminPage.locator("#photo-library-status").textContent();
    await adminPage.locator("#photo-files").setInputFiles([
      {name:"synthetic-room-a.png",mimeType:"image/png",buffer:tinyPng},
      {name:"synthetic-room-b.png",mimeType:"image/png",buffer:tinyPng},
    ]);
    const photoResponsePromise=adminPage.waitForResponse(response=>(
      new URL(response.url()).pathname==="/api/photo-assess"
    ));
    await adminPage.locator("#analyze-photos").click();
    const photoResponse=await photoResponsePromise;
    const photoResponseBody=await photoResponse.json();
    assert.equal(photoResponse.status(),200,"admin photo assessment API failed: "+JSON.stringify(photoResponseBody));
    await adminPage.waitForFunction(()=>(
      (document.querySelector("#photo-notice") as HTMLElement|null)?.style.display!=="none" &&
      !!document.querySelector("#photo-notice")?.textContent?.trim()
    ),undefined,{timeout:30000});
    const photoNoticeText=await adminPage.locator("#photo-notice").textContent();
    assert.match(photoNoticeText??"",/Сохранено фотографий: 2/,"admin photo upload was not confirmed by the UI: "+(photoNoticeText??""));
    await adminPage.waitForFunction((initial)=>(
      (document.querySelector("#photo-library-status")?.textContent??"")!==initial &&
      (document.querySelector("#photo-library-status")?.textContent??"")!=="Загружаем сохранённую галерею…"
    ),initialGalleryStatus,{timeout:30000});
    const galleryStatus=await adminPage.locator("#photo-library-status").textContent();
    assert.equal(await adminPage.locator("#photo-library [data-photo-id]").count(),2,
      "admin photo gallery did not load two saved images: "+(galleryStatus??""));
    const secondPhoto=adminPage.locator("#photo-library [data-photo-id]").nth(1);
    await secondPhoto.locator('button[data-move="up"]').click();
    await adminPage.locator("#save-photo-order").click();
    await adminPage.waitForFunction(()=>(
      (document.querySelector("#photo-library-status")?.textContent||"").includes("Порядок фотографий сохранён")
    ));
    await adminPage.locator('#photo-library [data-photo-id]').first().locator("button[data-cover]").click();
    await adminPage.waitForFunction(()=>(
      (document.querySelector("#photo-library-status")?.textContent||"").includes("Обложка сохранена")
    ));
    adminPage.on("dialog",dialog=>dialog.accept());
    await adminPage.locator('#photo-library [data-photo-id]').last().locator("button[data-delete]").click();
    await adminPage.waitForFunction(()=>document.querySelectorAll("#photo-library [data-photo-id]").length===1);
    assert.deepEqual(adminBrowserErrors,[],"admin photo workflow must not emit console or uncaught JavaScript errors");
    await adminPage.close();

    const inaccessibleOption=await page.locator("#passport-property-select option").evaluateAll(
      (options,id)=>options.some(option=>(option as HTMLOptionElement).value===id),
      browserUnassignedPropertyId,
    );
    assert.equal(inaccessibleOption,false,"property picker must not expose ungranted objects");

    await page.locator("#passport-property-select").selectOption(browserSecondPropertyId);
    await page.waitForFunction((id)=>(
      (document.querySelector('#property-form [name="propertyId"]') as HTMLInputElement|null)?.value===id
    ),browserSecondPropertyId);
    await page.waitForFunction(()=>(
      (document.querySelector("#passport-extracted-text") as HTMLTextAreaElement|null)?.value==="" &&
      (document.querySelector('#property-form [name="passportId"]') as HTMLInputElement|null)?.value==="" &&
      document.querySelectorAll("#pkp-facts-list article").length===0 &&
      document.querySelectorAll("#photo-library [data-photo-id]").length===0 &&
      document.querySelectorAll("#cards .result").length===0
    ));
    assert.match(
      await page.locator("#readiness-summary").textContent()??"",
      /Публикация через Content Studio не выполняется|Комплект собран для финальной проверки сотрудником/,
      "readiness must explain that this workflow prepares a draft for employee review and does not publish it",
    );
    assert.equal(
      await page.getByRole("button",{name:/опубликовать/i}).count(),
      0,
      "the local Content Studio workflow must not expose a publication action",
    );
    assert.deepEqual(browserErrors,[],"browser journey must not emit console or uncaught JavaScript errors; HTTP responses >=400: "+JSON.stringify(browserHttpFailures));
    await browser.close();
    browser=undefined;

    }

  }catch(error){
    if(server) throw new Error((error instanceof Error?error.message:String(error))+"\nServer output:\n"+serverOutput);
    throw error;
  }finally{
    if(browser) await browser.close().catch(()=>undefined);
    server?.kill("SIGTERM");
    if(server) await new Promise<void>(resolve=>{if(server!.exitCode!==null)return resolve();server!.once("exit",()=>resolve());setTimeout(()=>{server!.kill("SIGKILL");resolve();},3000);});
    await admin.query('DROP DATABASE IF EXISTS "'+database+'"').catch((error: unknown) => {
      console.error("Could not clean up passport HTTP integration database", database, error);
    });
    if(vision?.listening) await new Promise<void>(resolve=>vision!.close(()=>resolve()));
    await admin.end();
    await rm(workDir,{recursive:true,force:true});
  }
});
