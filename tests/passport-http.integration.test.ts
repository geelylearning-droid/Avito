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

test("HTTP passport import, review and draft gate are persisted and property-scoped", {skip:!baseUrl,timeout:120000}, async()=>{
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
  let visionPhotoRequests=0;
  const visionPort=await freePort();
  try{
    await admin.query('CREATE DATABASE "'+database+'"');
    const env={...process.env,DATABASE_URL:databaseUrl,CONTENT_STUDIO_MEDIA_DIR:mediaDir,CONTENT_STUDIO_HOST:"127.0.0.1",OPENAI_API_KEY:"synthetic-test-key",OPENAI_API_BASE_URL:"http://127.0.0.1:"+visionPort};
    const setup = new Pool({connectionString:databaseUrl,max:1});
    try {
      await setup.query("CREATE EXTENSION IF NOT EXISTS pgcrypto");
      await setup.query("CREATE TABLE properties (id uuid PRIMARY KEY, property_type text, status text, address text, complex_name text, rooms integer, area_m2 numeric, floor integer, floors_total integer, price_kopecks bigint, available boolean, source_payload jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now())");
      await setup.query("CREATE TABLE listings (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), property_id uuid NOT NULL REFERENCES properties(id), platform text NOT NULL CHECK (platform = 'avito'), external_item_id text, state text NOT NULL, autonomy_level text NOT NULL CHECK (autonomy_level IN ('L0','L1','L2','L3')), moderation_reason text, published_at timestamptz, activated_at timestamptz, expires_at timestamptz, archived_at timestamptz, last_platform_sync_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (platform, external_item_id))");
      await setup.query("CREATE TABLE source_records (id uuid PRIMARY KEY DEFAULT gen_random_uuid())");
      for (const migration of ["0009_content_versions.sql","0011_listing_media.sql","0012_media_semantics.sql","0013_media_analysis_state.sql","0014_media_visual_feedback.sql","0038_content_studio_version_selection.sql","0055_listing_media_storage.sql","0056_listing_media_cover.sql","0059_passport_documents.sql","0060_passport_reviewed_fields.sql","0061_property_knowledge_profile.sql","0062_property_fact_reviews.sql","0063_content_studio_employee_auth.sql","0064_passport_property_binding.sql","0065_passport_document_review_audit.sql","0067_content_generation_audit.sql","0068_listing_media_photo_roles.sql"]) {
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
             photoRole:visionPhotoRequests++%2===0?"LIVING_ROOM":"COVER_CANDIDATE",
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
    const reviewerDraftBody=await reviewerDraft.json() as {saved?:boolean;variants?:Array<{id:string;angle:string;title:string;description:string;usedFacts:string[]}>;preparationChecklist?:{readyForEmployeeReview:boolean}};
    assert.equal(reviewerDraft.status,200,JSON.stringify(reviewerDraftBody));
    assert.equal(reviewerDraftBody.saved,true);
    assert.equal(reviewerDraftBody.variants?.length,3,"the employee must receive three distinct content angles");
    assert.equal(copywriterRequests,1,"draft generation must use the synthetic copywriter endpoint, not the public API");
    assert.ok(reviewerDraftBody.variants?.every(item=>item.title.trim()&&item.description.length>=80));
    assert.ok(reviewerDraftBody.variants?.every(item=>item.usedFacts.length>0),"generated variants must retain references to verified PKP facts");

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
      const loadedMedia=await adminPage.evaluate(async propertyId=>{
        const response=await fetch("/api/photo-library?propertyId="+encodeURIComponent(propertyId));
        if(!response.ok) throw new Error("photo library metadata request failed: "+response.status);
        return response.json();
      },browserPropertyId) as {photos:Array<{kind?:string;width?:number;height?:number}>};
      assert.equal(loadedMedia.photos.length,2);
      assert.ok(loadedMedia.photos.every(photo=>photo.kind!==undefined&&photo.width===640&&photo.height===480),
        "photo library must return persisted kind, width and height for cover scoring: "+JSON.stringify(loadedMedia.photos));
      assert.match(await adminPage.locator("#photo-cover-recommendation").textContent()??"",/Рекомендация обложки/,
        "cover recommendation must be visible in the employee gallery");
      const roleTexts=await adminPage.locator("#photo-library [data-photo-id]").allTextContents();
      assert.ok(roleTexts.some(value=>value.includes("Тип: LIVING_ROOM")),"gallery must show the recognized living-room role: "+roleTexts.join(" | "));
      assert.ok(roleTexts.some(value=>value.includes("Тип: COVER_CANDIDATE")),"gallery must show the recognized cover-candidate role: "+roleTexts.join(" | "));
      const galleryRecommendation=adminPage.locator("#photo-gallery-recommendation");
      await galleryRecommendation.waitFor({state:"visible"});
      assert.match(await galleryRecommendation.textContent()??"",/Рекомендуемый порядок фотографий/,
        "two recognized photo roles must produce an explained gallery-order recommendation");
      const beforeRecommendation=await adminPage.locator("#photo-library [data-photo-id]").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("data-photo-id")));
      await galleryRecommendation.locator('button[data-apply-gallery-order]').click();
      await adminPage.waitForFunction(()=>(
        (document.querySelector("#photo-library-status")?.textContent||"").includes("Рекомендуемый порядок сохранён")
      ));
      const afterRecommendation=await adminPage.locator("#photo-library [data-photo-id]").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("data-photo-id")));
      assert.equal(afterRecommendation[0],beforeRecommendation[1],
        "role-based recommendation must move the cover candidate ahead of the living-room photo");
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
