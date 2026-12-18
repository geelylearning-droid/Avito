import assert from "node:assert/strict";
import test from "node:test";
import { PostgresContentStudioStore } from "../src/infrastructure/db/postgres-content-studio-store.js";

test("content studio saves property and all generated variants in one transaction", async () => {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const client = {
    async query(sql: string, params?: unknown[]) { calls.push({ sql, params }); return { rows: [], rowCount: 1 }; },
    release() {},
  };
  const db = {
    async query(sql: string, params?: unknown[]) { calls.push({ sql, params }); return { rows: [], rowCount: 0 }; },
    async connect() { return client; },
  };
  const store = new PostgresContentStudioStore(db);
  const property = {
    id: "11111111-1111-4111-8111-111111111111", propertyType: "apartment", status: "UNKNOWN" as const,
    rooms: 2, areaM2: 61, priceKopecks: 12_500_000_00, features: ["гардеробная"], advantages: [],
    disadvantages: [], infrastructureFacts: [], transportFacts: [], targetAudiences: ["семья"],
    provenance: {}, createdAt: "2026-11-08T10:00:00.000Z", updatedAt: "2026-11-08T10:00:00.000Z",
  };
  const version = {
    id: "22222222-2222-4222-8222-222222222222", propertyId: property.id,
    title: "Двухкомнатная квартира", description: "Описание", sellingPoints: [], claims: [],
    complianceStatus: "PASSED" as const, createdAt: "2026-11-08T10:01:00.000Z",
  };
  assert.equal(await store.saveDraft(property, [version], { city: "Казань", district: "Советский", searchIntent: "2-комнатная квартира" }), true);
  assert.equal(calls[0]?.sql, "BEGIN");
  assert.match(calls[1]?.sql ?? "", /INSERT INTO properties/);
  assert.match(calls[2]?.sql ?? "", /INSERT INTO content_versions/);
  const persistedPayload = String(calls[1]?.params?.[10] ?? "");
  assert.match(persistedPayload, /"city":"Казань"/);
  assert.match(persistedPayload, /"district":"Советский"/);
  assert.match(persistedPayload, /"searchIntent":"2-комнатная квартира"/);
  assert.equal(calls[3]?.sql, "COMMIT");
});

test("single-property passport draft persistence rechecks the reviewer grant before saving versions", async () => {
  const calls: string[] = [];
  const client = {
    async query(sql: string) {
      calls.push(sql);
      if (sql.includes("FROM content_studio_users")) return { rows: [{ id: "employee-id", role: "reviewer" }], rowCount: 1 };
      if (sql.includes("FROM content_studio_property_grants")) return { rows: [], rowCount: 0 };
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const db = { async query() { return { rows: [], rowCount: 0 }; }, async connect() { return client; } };
  const store = new PostgresContentStudioStore(db);
  const property = {
    id: "11111111-1111-4111-8111-111111111111", propertyType: "apartment", status: "AVAILABLE" as const,
    features: [], advantages: [], disadvantages: [], infrastructureFacts: [], transportFacts: [],
    targetAudiences: [], provenance: {}, createdAt: "2026-12-18T08:00:00.000Z", updatedAt: "2026-12-18T08:00:00.000Z",
  };
  const version = {
    id: "22222222-2222-4222-8222-222222222222", propertyId: property.id,
    title: "Заголовок", description: "Описание", sellingPoints: [], claims: [],
    complianceStatus: "REVIEW" as const, createdAt: "2026-12-18T08:01:00.000Z",
  };
  await assert.rejects(
    store.saveDraft(property, [version], {}, {
      generatedByUserId: "33333333-3333-4333-8333-333333333333",
      passportId: "44444444-4444-4444-8444-444444444444",
      model: "test-model",
      inputSha256: "a".repeat(64),
      generatedVersionIds: [version.id],
      reviewedPassportFields: { area: "47.15" },
      verifiedFacts: [],
      strictExistingProperty: true,
    }),
    /current property grant is missing/,
  );
  assert.deepEqual(calls, [
    "BEGIN",
    "SELECT id,role FROM content_studio_users\n       WHERE id=$1::uuid AND is_active=true AND role IN ('admin','reviewer')\n       FOR SHARE",
    "SELECT user_id FROM content_studio_property_grants\n         WHERE user_id=$1::uuid AND property_id=$2::uuid FOR SHARE",
    "ROLLBACK",
  ]);
  assert.equal(calls.some(sql => sql.includes("INSERT INTO content_versions")), false,
    "a revoked grant must prevent final version persistence");
});

test("content studio saves manual edits as a new REVIEW version after atomic employee and property authorization", async () => {
  const calls: Array<{sql:string;params?:unknown[]}> = [];
  const client = {
    async query(sql:string,params?:unknown[]) {
      calls.push({sql,params});
      if (sql.includes("SELECT property_id::text AS property_id FROM content_versions")) return {rows:[{property_id:"property-id"}],rowCount:1};
      if (sql.includes("FROM content_studio_users")) return {rows:[{id:"employee-id",role:"reviewer"}],rowCount:1};
      if (sql.includes("FROM content_studio_property_grants")) return {rows:[{user_id:"employee-id"}],rowCount:1};
      if (sql.includes("FROM properties")) return {rows:[{id:"property-id"}],rowCount:1};
      if (sql.includes("SELECT * FROM content_versions")) return {rows:[{
        id:"version-original",property_id:"property-id",listing_id:null,title:"Старый",description:"Старое описание",
        audience:"Семья",selling_points:["светлая"],claims:[],generator:{angle:"FACT_FIRST"},
      }],rowCount:1};
      return {rows:[],rowCount:1};
    },
    release() {},
  };
  const db = { async query() { return {rows:[],rowCount:0}; }, async connect() { return client; } };
  const store = new PostgresContentStudioStore(db);
  const newId = await store.updateVersion("version-original","Новый заголовок","Новое описание","employee-id");
  assert.ok(newId);
  assert.equal(calls[0]?.sql,"BEGIN");
  assert.match(calls[1]?.sql ?? "",/SELECT property_id::text AS property_id FROM content_versions/);
  assert.match(calls[2]?.sql ?? "",/content_studio_users.*FOR SHARE/);
  assert.match(calls[3]?.sql ?? "",/content_studio_property_grants.*FOR SHARE/);
  assert.match(calls[4]?.sql ?? "",/FROM properties.*FOR SHARE/);
  assert.match(calls[5]?.sql ?? "",/content_versions WHERE id=\$1 AND property_id=\$2::uuid FOR UPDATE/);
  assert.match(calls[6]?.sql ?? "",/INSERT INTO content_versions/);
  assert.match(calls[6]?.sql ?? "",/'REVIEW'/);
  assert.equal(calls[7]?.sql,"COMMIT");
  assert.equal(calls[6]?.params?.[1],"property-id");
  assert.equal(calls[6]?.params?.[3],"Новый заголовок");
});

test("content studio refuses a version edit when the reviewer property grant is revoked before the final transaction", async () => {
  const calls: string[] = [];
  const client = {
    async query(sql:string) {
      calls.push(sql);
      if (sql.includes("SELECT property_id::text AS property_id FROM content_versions")) return {rows:[{property_id:"property-id"}],rowCount:1};
      if (sql.includes("FROM content_studio_users")) return {rows:[{id:"employee-id",role:"reviewer"}],rowCount:1};
      if (sql.includes("FROM content_studio_property_grants")) return {rows:[],rowCount:0};
      return {rows:[],rowCount:1};
    },
    release() {},
  };
  const db = { async query() { return {rows:[],rowCount:0}; }, async connect() { return client; } };
  const store = new PostgresContentStudioStore(db);
  assert.equal(await store.updateVersion("version-original","Новый заголовок","Новое описание","employee-id"),undefined);
  assert.deepEqual(calls,[
    "BEGIN",
    "SELECT property_id::text AS property_id FROM content_versions WHERE id=$1",
    "SELECT id::text,role FROM content_studio_users WHERE id=$1::uuid AND is_active=true FOR SHARE",
    "SELECT user_id FROM content_studio_property_grants WHERE user_id=$1::uuid AND property_id=$2::uuid FOR SHARE",
    "ROLLBACK",
  ]);
});

test("content studio returns a saved object's version history", async () => {
  const db = {
    async query(sql: string) {
      if (sql.includes("FROM content_versions")) return { rows: [{
        id: "version-id", property_id: "property-id", title: "Заголовок", description: "Текст",
        selling_points: [], claims: [], generator: { angle: "FACT_FIRST" },
        compliance_status: "PASSED", created_at: new Date("2026-11-08T10:00:00.000Z"),
      }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    },
    async connect() { throw new Error("not used"); },
  };
  const store = new PostgresContentStudioStore(db);
  const versions = await store.listVersions("property-id");
  assert.equal(versions.length, 1);
  assert.equal(versions[0]?.angle, "FACT_FIRST");
  assert.equal(versions[0]?.title, "Заголовок");
});


test("content studio selects exactly one version under the current employee grant", async () => {
  const calls: Array<{sql:string;params?:unknown[]}> = [];
  const client = {
    async query(sql:string,params?:unknown[]) {
      calls.push({sql,params});
      if (sql.includes("SELECT property_id::text AS property_id FROM content_versions")) return {rows:[{property_id:"property-a"}],rowCount:1};
      if (sql.includes("FROM content_studio_users")) return {rows:[{id:"employee-id",role:"reviewer"}],rowCount:1};
      if (sql.includes("FROM content_studio_property_grants")) return {rows:[{user_id:"employee-id"}],rowCount:1};
      if (sql.includes("FROM properties")) return {rows:[{id:"property-a"}],rowCount:1};
      if (sql.includes("SELECT id FROM content_versions")) return {rows:[{id:"version-b"}],rowCount:1};
      return {rows:[],rowCount:1};
    },
    release() {},
  };
  const db = {
    async query(sql:string,params?:unknown[]) { calls.push({sql,params}); return {rows:[],rowCount:0}; },
    async connect() { return client; },
  };
  const store = new PostgresContentStudioStore(db);
  assert.equal(await store.selectVersion("property-a","version-b","employee-id"),true);
  assert.equal(calls[0]?.sql,"BEGIN");
  assert.match(calls[1]?.sql ?? "",/property_id::text AS property_id FROM content_versions/);
  assert.match(calls[2]?.sql ?? "",/content_studio_users.*FOR SHARE/);
  assert.match(calls[3]?.sql ?? "",/content_studio_property_grants.*FOR SHARE/);
  assert.match(calls[4]?.sql ?? "",/FROM properties.*FOR SHARE/);
  assert.match(calls[5]?.sql ?? "",/content_versions WHERE id=\$1 AND property_id=\$2 FOR UPDATE/);
  assert.match(calls[6]?.sql ?? "",/SET is_selected=false WHERE property_id=\$1/);
  assert.match(calls[7]?.sql ?? "",/SET is_selected=true WHERE id=\$1 AND property_id=\$2/);
  assert.equal(calls[8]?.sql,"COMMIT");
});

test("content studio refuses selecting a version belonging to another property", async () => {
  const calls:string[]=[];
  const client = {
    async query(sql:string) { calls.push(sql); return {rows:[],rowCount:0}; },
    release() {},
  };
  const db = { async query() { return {rows:[],rowCount:0}; }, async connect() { return client; } };
  const store = new PostgresContentStudioStore(db);
  assert.equal(await store.selectVersion("property-a","version-from-b","employee-id"),false);
  assert.deepEqual(calls,[
    "BEGIN",
    "SELECT property_id::text AS property_id FROM content_versions WHERE id=$1 AND property_id=$2",
    "ROLLBACK",
  ]);
});


test("content generation audit is committed atomically with its generated versions", async () => {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const client = {
    async query(sql: string, params?: unknown[]) { calls.push({ sql, params }); return { rows: [], rowCount: 1 }; },
    release() {},
  };
  const db = {
    async query(sql: string, params?: unknown[]) { calls.push({ sql, params }); return { rows: [], rowCount: 0 }; },
    async connect() { return client; },
  };
  const store = new PostgresContentStudioStore(db);
  const property = {
    id: "11111111-1111-4111-8111-111111111111", propertyType: "apartment", status: "UNKNOWN" as const,
    features: [], advantages: [], disadvantages: [], infrastructureFacts: [], transportFacts: [],
    targetAudiences: [], provenance: {}, createdAt: "2026-12-16T10:00:00.000Z", updatedAt: "2026-12-16T10:00:00.000Z",
  };
  const version = {
    id: "22222222-2222-4222-8222-222222222222", propertyId: property.id,
    title: "Заголовок", description: "Описание", sellingPoints: [], claims: [],
    complianceStatus: "REVIEW" as const, createdAt: "2026-12-16T10:01:00.000Z",
  };
  await store.saveDraft(property, [version], {}, {
    generatedByUserId: "33333333-3333-4333-8333-333333333333",
    model: "test-model",
    inputSha256: "a".repeat(64),
    generatedVersionIds: [version.id],
  });
  assert.equal(calls[0]?.sql, "BEGIN");
  assert.match(calls[2]?.sql ?? "", /INSERT INTO content_versions/);
  assert.match(calls[3]?.sql ?? "", /INSERT INTO content_generation_audit/);
  assert.equal(calls[3]?.params?.[0], property.id);
  assert.equal(calls[3]?.params?.[1], "33333333-3333-4333-8333-333333333333");
  assert.equal(calls[4]?.sql, "COMMIT");
});


test("content studio rejects a generated version bound to a different property before opening a transaction",async()=>{
  let connectCalls=0;
  const db={
    async query(){return {rows:[],rowCount:0};},
    async connect(){connectCalls++;throw new Error("transaction must not start");},
  };
  const store=new PostgresContentStudioStore(db);
  const property={id:"11111111-1111-4111-8111-111111111111",propertyType:"apartment"} as any;
  const version={id:"22222222-2222-4222-8222-222222222222",propertyId:"33333333-3333-4333-8333-333333333333"} as any;
  await assert.rejects(store.saveDraft(property,[version]),/must have unique IDs and belong to the exact target property/);
  assert.equal(connectCalls,0);
});
