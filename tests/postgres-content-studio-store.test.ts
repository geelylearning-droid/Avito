import assert from "node:assert/strict";
import test from "node:test";
import { PostgresContentStudioStore } from "../src/infrastructure/db/postgres-content-studio-store.js";
import type { ContentVersion, Property } from "../src/domain/model.js";

test("batch content version lookup handles 1,500 IDs with one ordered UUID-array parameter", async () => {
  const ids = Array.from({ length: 1500 }, (_, index) =>
    "00000000-0000-4000-8000-" + String(index + 1).padStart(12, "0"));
  let capturedSql = "";
  let capturedParams: unknown[] | undefined;
  const db = {
    async query(sql: string, params?: unknown[]) {
      capturedSql = sql;
      capturedParams = params;
      return { rows: ids.map((id) => ({
        id, title: "Заголовок " + id, description: "Описание", compliance_status: "PASSED",
        generator: { batchVariantRank: 0, newBuildAcceptance: { status: "READY", hardBlockers: [] }, strategyMap: { primaryArgument: "семейный сценарий" } }, claims: [],
      })) };
    },
    async connect() { throw new Error("not used"); },
  };
  const store = new PostgresContentStudioStore(db);
  const versions = await store.listBatchLotContentVersions(ids);
  assert.equal(versions.length, 1500);
  assert.match(capturedSql, /unnest\(\$1::uuid\[\]\) WITH ORDINALITY/);
  assert.match(capturedSql, /ORDER BY requested\.position/);
  assert.equal(capturedParams?.length, 1, "all IDs must be sent as one UUID-array bind parameter");
  assert.deepEqual(capturedParams?.[0], ids);
  assert.equal(versions[0]?.id, ids[0]);
  assert.equal(versions.at(-1)?.id, ids.at(-1));
  assert.equal(versions[0]?.complianceStatus, "PASSED");
  assert.deepEqual(versions[0]?.newBuildAcceptance, { status: "READY", hardBlockers: [] });
  assert.deepEqual(versions[0]?.strategyMap, { primaryArgument: "семейный сценарий" });
});

test("batch lot content version IDs are ordered by explicit variant rank, not insert timestamp", async () => {
  let capturedSql = "";
  const db = {
    async query(sql: string) {
      capturedSql = sql;
      return { rows: [{ id: "primary" }, { id: "secondary" }, { id: "third" }] };
    },
    async connect() { throw new Error("not used"); },
  };
  const store = new PostgresContentStudioStore(db);
  assert.deepEqual(await store.listBatchLotContentVersionIds("batch-lot-key"), ["primary", "secondary", "third"]);
  assert.match(capturedSql, /ORDER BY \(generator->>'batchVariantRank'\)::integer NULLS LAST,created_at,id/);
});

test("batch draft content and generated checkpoint commit in one lease-fenced transaction", async () => {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const ids = [
    "11111111-1111-4111-8111-111111111111",
    "22222222-2222-4222-8222-222222222222",
    "33333333-3333-4333-8333-333333333333",
  ];
  const client = {
    async query(sql: string, params?: unknown[]) {
      calls.push({ sql, params });
      if (sql.includes("SELECT 1 FROM newbuild_batch_lot_checkpoints")) return { rows: [{ "?column?": 1 }], rowCount: 1 };
      if (sql.includes("SELECT id FROM content_versions WHERE generator")) return { rows: ids.map((id) => ({ id })), rowCount: 3 };
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const db = {
    async query(sql: string, params?: unknown[]) { calls.push({ sql, params }); return { rows: [], rowCount: 0 }; },
    async connect() { return client; },
  };
  const store = new PostgresContentStudioStore(db);
  const property = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", propertyType: "apartment", status: "UNKNOWN",
    features: [], advantages: [], disadvantages: [], infrastructureFacts: [], transportFacts: [],
    targetAudiences: [], provenance: {}, createdAt: "2026-12-22T10:00:00.000Z", updatedAt: "2026-12-22T10:00:00.000Z",
  } as Property;
  const versions = ids.map((id, index) => ({
    id, propertyId: property.id, title: "Вариант " + index, description: "Описание варианта " + index,
    sellingPoints: [], claims: [], complianceStatus: "PASSED" as const,
    generator: {
      batchLotIdempotencyKey: "passport:1:lot-1:PLANNED:context",
      angle: ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"][index],
      batchVariantRank: index,
      newBuildAcceptance: { status: index === 0 ? "READY" : "NOT_READY", hardBlockers: [] },
    },
    createdAt: "2026-12-22T10:01:00.000Z",
  })) as unknown as ContentVersion[];

  const persistedIds = await store.saveBatchDraftWithLease({
    property, versions, batchId: "batch-1", lotId: "lot-1",
    idempotencyKey: "passport:1:lot-1:PLANNED:context", leaseToken: "lease-1",
  });
  assert.deepEqual(persistedIds, ids);
  const sql = calls.map((call) => call.sql);
  assert.equal(sql[0], "BEGIN");
  assert.match(sql[1] ?? "", /SELECT 1 FROM newbuild_batch_lot_checkpoints/);
  assert.match(sql[1] ?? "", /lease_token=\$4/);
  assert.match(sql[1] ?? "", /FOR UPDATE/);
  assert.ok(sql.findIndex((query) => query.includes("INSERT INTO properties")) > 1);
  assert.ok(sql.findIndex((query) => query.includes("INSERT INTO content_versions")) > 1);
  assert.ok(sql.findIndex((query) => query.includes("UPDATE newbuild_batch_lot_checkpoints")) > 1);
  assert.equal(sql.at(-1), "COMMIT");
  const contentInsert = calls.find((call) => call.sql.includes("INSERT INTO content_versions"));
  const persistedGenerator = JSON.parse(String(contentInsert?.params?.[8])) as Record<string, unknown>;
  assert.deepEqual(persistedGenerator.newBuildAcceptance, { status: "READY", hardBlockers: [] },
    "the primary version's editorial acceptance must be committed with the content row before GENERATED checkpoint");
  const checkpoint = calls.find((call) => call.sql.includes("UPDATE newbuild_batch_lot_checkpoints"));
  assert.match(checkpoint?.sql ?? "", /status='GENERATED'/);
  assert.match(checkpoint?.sql ?? "", /lease_token=NULL/);
});

test("batch draft persistence rolls back before writing content when its lease is stale", async () => {
  const calls: string[] = [];
  const client = {
    async query(sql: string) {
      calls.push(sql);
      if (sql.includes("SELECT 1 FROM newbuild_batch_lot_checkpoints")) return { rows: [], rowCount: 0 };
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const db = {
    async query(sql: string) { calls.push(sql); return { rows: [], rowCount: 0 }; },
    async connect() { return client; },
  };
  const store = new PostgresContentStudioStore(db);
  const property = { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" } as Property;
  await assert.rejects(() => store.saveBatchDraftWithLease({
    property, versions: [], batchId: "batch-1", lotId: "lot-1",
    idempotencyKey: "lot-key", leaseToken: "stale-lease",
  }), /lease expired or is no longer owned/);
  assert.equal(calls[0], "BEGIN");
  assert.match(calls[1] ?? "", /SELECT 1 FROM newbuild_batch_lot_checkpoints/);
  assert.equal(calls.at(-1), "ROLLBACK");
  assert.ok(!calls.some((query) => query.includes("INSERT INTO properties")));
  assert.ok(!calls.some((query) => query.includes("INSERT INTO content_versions")));
});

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
  assert.equal(await store.saveDraft(property, [version]), true);
  assert.equal(calls[0]?.sql, "BEGIN");
  assert.match(calls[1]?.sql ?? "", /INSERT INTO properties/);
  assert.match(calls[2]?.sql ?? "", /INSERT INTO content_versions/);
  assert.equal(calls[3]?.sql, "COMMIT");
});

test("content studio saves manual edits as a new REVIEW version and preserves the original", async () => {
  const calls: Array<{sql:string;params?:unknown[]}> = [];
  const client = {
    async query(sql:string,params?:unknown[]) {
      calls.push({sql,params});
      if (sql.includes("SELECT * FROM content_versions")) return {rows:[{
        id:"version-original",property_id:"property-id",listing_id:null,title:"Старый",description:"Старое описание",
        audience:"Семья",selling_points:["светлая"],claims:[],generator:{angle:"FACT_FIRST",passportId:"passport-1",passportVersion:3,selectedLotId:"lot-7",displayedCharacteristics:["Площадь: 61 м²","Этаж: 8"],newBuildAcceptance:{status:"READY",hardBlockers:[]}},
      }],rowCount:1};
      return {rows:[],rowCount:1};
    },
    release() {},
  };
  const db = { async query() { return {rows:[],rowCount:0}; }, async connect() { return client; } };
  const store = new PostgresContentStudioStore(db);
  const newId = await store.updateVersion("version-original","Новый заголовок","Новое описание");
  assert.ok(newId);
  assert.equal(calls[0]?.sql,"BEGIN");
  assert.match(calls[1]?.sql ?? "",/SELECT \* FROM content_versions WHERE id=\$1 FOR UPDATE/);
  assert.match(calls[2]?.sql ?? "",/INSERT INTO content_versions/);
  assert.match(calls[2]?.sql ?? "",/'REVIEW'/);
  assert.equal(calls[3]?.sql,"COMMIT");
  assert.equal(calls[2]?.params?.[1],"property-id");
  assert.equal(calls[2]?.params?.[3],"Новый заголовок");
  const nextGenerator = JSON.parse(String(calls[2]?.params?.[8])) as Record<string, unknown>;
  assert.equal(nextGenerator.editedFromVersionId, "version-original");
  assert.deepEqual(nextGenerator.displayedCharacteristics, ["Площадь: 61 м²","Этаж: 8"], "manual history edits must preserve version-scoped structured characteristics");
  assert.equal(nextGenerator.passportId, "passport-1");
  assert.equal(nextGenerator.passportVersion, 3);
  assert.equal(nextGenerator.selectedLotId, "lot-7");
  assert.equal(nextGenerator.newBuildAcceptance, undefined, "a changed draft must not inherit automated acceptance");
  assert.match(calls[2]?.sql ?? "", /is_selected\)/, "the edited version must not silently become the selected version");
  assert.equal(calls.some(call => call.sql.includes("content_operator_reviews")), false, "the original version's append-only manager decision must remain attached only to the original ID");
});

test("content studio persists an automated editorial review and its publication acceptance on the exact version", async () => {
  let capturedSql = "";
  let capturedParams: unknown[] | undefined;
  const db = {
    async query(sql:string,params?:unknown[]) {
      capturedSql=sql;
      capturedParams=params;
      return {rows:[{id:"version-1"}],rowCount:1};
    },
    async connect() { throw new Error("not used"); },
  };
  const store = new PostgresContentStudioStore(db);
  const saved = await store.recordAutomatedReview({
    versionId:"version-1",
    complianceStatus:"REVIEW",
    automatedReview:{
      verdict:"REVIEW",
      reviewedAt:"2026-12-23T12:00:00.000Z",
      issues:[{
        code:"cta_missing",severity:"REVIEW",message:"Не найден конкретный CTA.",
        reason:"Покупателю не предложен следующий шаг.",
        suggestedAction:"Добавьте один конкретный CTA в чат.",
        route:"COMPLIANCE",
      }],
    },
    newBuildAcceptance:{
      status:"NOT_READY",score:6,maximumScore:10,threshold:9,
      hardBlockers:["mandatory_field_missing:availability"],managerQuestions:["Подтвердить наличие лота."],
      criteria:[{key:"COMPLIANCE",score:1,maximumScore:2}],
      checks:[{id:"L1_READY_LEAD_MAGNET",criterion:"LEAD_MAGNET",passed:false,evidence:[],failure:"Не подтверждён материал."}],
    },
  });
  assert.equal(saved,true);
  assert.match(capturedSql,/UPDATE content_versions/);
  assert.match(capturedSql,/generator=COALESCE\(generator,'\{\}'::jsonb\) \|\| \$2::jsonb/);
  assert.match(capturedSql,/compliance_status=\$3/);
  const metadata=JSON.parse(String(capturedParams?.[1]));
  assert.equal(metadata.automatedReview.verdict,"REVIEW");
  assert.equal(metadata.automatedReview.issues[0].code,"cta_missing");
  assert.equal(metadata.newBuildAcceptance.status,"NOT_READY");
  assert.equal(metadata.newBuildAcceptance.criteria[0].key,"COMPLIANCE");
  assert.equal(metadata.newBuildAcceptance.checks[0].id,"L1_READY_LEAD_MAGNET");
  assert.equal(capturedParams?.[2],"REVIEW");
});

test("editing a batch draft atomically replaces its checkpoint reference with the REVIEW version", async () => {
  const calls: Array<{sql:string;params?:unknown[]}> = [];
  const client = {
    async query(sql:string,params?:unknown[]) {
      calls.push({sql,params});
      if (sql.includes("SELECT * FROM content_versions")) return {rows:[{
        id:"version-original",property_id:"property-id",listing_id:null,title:"Старый",description:"Старое описание",
        audience:null,selling_points:[],claims:[],generator:{batchLotIdempotencyKey:"passport%3A1%3Alot%3APLANNED%3Ahash"},
      }],rowCount:1};
      if (sql.includes("UPDATE newbuild_batch_lot_checkpoints")) return {rows:[],rowCount:1};
      return {rows:[],rowCount:1};
    },
    release() {},
  };
  const db = { async query() { return {rows:[],rowCount:0}; }, async connect() { return client; } };
  const store = new PostgresContentStudioStore(db);
  const newId = await store.updateVersion("version-original","Новый заголовок","Новое описание","passport%3A1%3Alot%3APLANNED%3Ahash");
  assert.ok(newId);
  const checkpoint = calls.find(call=>call.sql.includes("UPDATE newbuild_batch_lot_checkpoints"));
  assert.ok(checkpoint, "batch checkpoint must be updated in the same database transaction");
  assert.match(checkpoint?.sql ?? "",/jsonb_array_elements_text/);
  assert.match(checkpoint?.sql ?? "",/content_version_ids @> jsonb_build_array/);
  assert.deepEqual(checkpoint?.params,[
    "passport%3A1%3Alot%3APLANNED%3Ahash","version-original",newId,
  ]);
  assert.equal(calls.at(-1)?.sql,"COMMIT");
});

test("batch edit rolls back the new version if its checkpoint reference cannot be replaced", async () => {
  const calls: string[] = [];
  const client = {
    async query(sql:string) {
      calls.push(sql);
      if (sql.includes("SELECT * FROM content_versions")) return {rows:[{
        id:"version-original",property_id:"property-id",generator:{batchLotIdempotencyKey:"lot-key"},
      }],rowCount:1};
      if (sql.includes("UPDATE newbuild_batch_lot_checkpoints")) return {rows:[],rowCount:0};
      return {rows:[],rowCount:1};
    },
    release() {},
  };
  const db = { async query() { return {rows:[],rowCount:0}; }, async connect() { return client; } };
  const store = new PostgresContentStudioStore(db);
  await assert.rejects(
    store.updateVersion("version-original","Новый заголовок","Новое описание","lot-key"),
    /original batch draft is no longer linked to a generation checkpoint/i,
  );
  assert.equal(calls.at(-1),"ROLLBACK");
});

test("content studio returns a saved object's version history", async () => {
  const db = {
    async query(sql: string) {
      if (sql.includes("FROM content_versions")) return { rows: [{
        id: "version-id", property_id: "property-id", title: "Заголовок", description: "Текст",
        selling_points: [], claims: [], generator: { angle: "FACT_FIRST" },
        operator_review_history: [
          {decision:"NEEDS_CHANGES",rationale:"Добавить подтверждение срока сдачи",reviewerLabel:"Менеджер",recordedAt:"2026-11-08T10:02:00.000Z"},
          {decision:"APPROVED",rationale:"Проверено после исправления",reviewerLabel:"Старший менеджер",recordedAt:"2026-11-08T10:05:00.000Z"},
        ],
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
  assert.deepEqual(versions[0]?.operatorReviewHistory?.map(item=>item.decision),["NEEDS_CHANGES","APPROVED"]);
  assert.equal(versions[0]?.operatorReviewHistory?.[0]?.rationale,"Добавить подтверждение срока сдачи");
});


test("content studio marks approved history versions stale when their passport source advances", async () => {
  const db = {
    async query(sql:string) {
      if (sql.includes("FROM content_versions")) return {rows:[
        {
          id:"stale-version",property_id:"property-id",title:"Устаревший",description:"Текст",
          selling_points:[],claims:[],generator:{passportId:"passport-1",passportVersion:2},
          compliance_status:"PASSED",created_at:new Date("2026-12-19T10:00:00.000Z"),
          latest_passport_version:3,
        },
        {
          id:"current-version",property_id:"property-id",title:"Актуальный",description:"Текст",
          selling_points:[],claims:[],generator:{passportId:"passport-1",passportVersion:3},
          compliance_status:"PASSED",created_at:new Date("2026-12-19T10:01:00.000Z"),
          latest_passport_version:3,
        },
      ],rowCount:2};
      return {rows:[],rowCount:0};
    },
    async connect() { throw new Error("not used"); },
  };
  const store = new PostgresContentStudioStore(db);
  const versions = await store.listVersions("property-id");
  assert.equal(versions.find(item=>item.id==="stale-version")?.passportSourceCurrent,false);
  assert.equal(versions.find(item=>item.id==="current-version")?.passportSourceCurrent,true);
});

test("owner decision can be recorded regardless of automated check status", async () => {
  const calls: string[] = [];
  const client = {
    async query(sql:string) {
      calls.push(sql);
      if (sql.includes("SELECT compliance_status,generator")) return {rows:[{
        compliance_status:"REVIEW",
        generator:{newBuildAcceptance:{status:"READY",hardBlockers:[]}},
      }],rowCount:1};
      return {rows:[],rowCount:1};
    },
    release() {},
  };
  const db = { async query() { return {rows:[],rowCount:0}; }, async connect() { return client; } };
  const store = new PostgresContentStudioStore(db);
  const review = await store.recordOperatorReview({contentVersionId:"version-id",decision:"APPROVED",rationale:"Проверено менеджером",reviewerLabel:"Менеджер"});
  assert.equal(review.decision,"APPROVED");
  assert.equal(calls.some(sql=>sql.includes("INSERT INTO content_operator_reviews")),true);
});

test("owner decision is stored without automated readiness or passport freshness gates", async () => {
  const calls: string[] = [];
  const client = {
    async query(sql:string,params?:unknown[]) {
      calls.push(sql);
      if (sql.includes("SELECT compliance_status,generator")) return {rows:[{
        compliance_status:"PASSED",
        generator:{passportId:"passport-1",passportVersion:2,newBuildAcceptance:{status:"READY",hardBlockers:[]}},
      }],rowCount:1};
      if (sql.includes("SELECT MAX(version) AS latest_version")) return {rows:[{latest_version:2}],rowCount:1};
      return {rows:[],rowCount:1};
    },
    release() {},
  };
  const db = { async query() { return {rows:[],rowCount:0}; }, async connect() { return client; } };
  const store = new PostgresContentStudioStore(db);
  const review = await store.recordOperatorReview({
    contentVersionId:"version-id",decision:"APPROVED",rationale:"Проверено менеджером",reviewerLabel:"Менеджер",
  });
  assert.equal(review.decision,"APPROVED");
  assert.ok(calls.some(sql=>sql.includes("INSERT INTO content_operator_reviews")));
  assert.equal(calls[0],"BEGIN");
  assert.equal(calls.at(-1),"COMMIT");
});

test("a newer passport version does not block the owner's decision", async () => {
  const calls: Array<{sql:string;params?:unknown[]}> = [];
  const client = {
    async query(sql:string,params?:unknown[]) {
      calls.push({sql,params});
      if (sql.includes("SELECT compliance_status,generator")) return {rows:[{
        compliance_status:"PASSED",
        generator:{passportId:"passport-1",passportVersion:2,newBuildAcceptance:{status:"READY",hardBlockers:[]}},
      }],rowCount:1};
      if (sql.includes("SELECT MAX(version) AS latest_version")) return {rows:[{latest_version:3}],rowCount:1};
      return {rows:[],rowCount:1};
    },
    release() {},
  };
  const db = { async query() { return {rows:[],rowCount:0}; }, async connect() { return client; } };
  const store = new PostgresContentStudioStore(db);
  const review=await store.recordOperatorReview({
    contentVersionId:"version-id",decision:"APPROVED",
    rationale:"Проверено менеджером по исходному паспорту",reviewerLabel:"Менеджер",
  });
  assert.equal(review.decision,"APPROVED");
  assert.equal(calls.some(call=>call.sql.includes("SELECT MAX(version) AS latest_version")),false);
  assert.ok(calls.some(call=>call.sql.includes("INSERT INTO content_operator_reviews")));
  assert.equal(calls.at(-1)?.sql,"COMMIT");
});

test("owner decision does not require passport lineage metadata", async () => {
  const calls: string[] = [];
  const client = {
    async query(sql:string) {
      calls.push(sql);
      if (sql.includes("SELECT compliance_status,generator")) return {rows:[{
        compliance_status:"PASSED",
        generator:{passportId:"passport-1",newBuildAcceptance:{status:"READY",hardBlockers:[]}},
      }],rowCount:1};
      return {rows:[],rowCount:1};
    },
    release() {},
  };
  const db = { async query() { return {rows:[],rowCount:0}; }, async connect() { return client; } };
  const store = new PostgresContentStudioStore(db);
  const review=await store.recordOperatorReview({
    contentVersionId:"version-id",decision:"APPROVED",
    rationale:"Проверено менеджером по исходному паспорту",reviewerLabel:"Менеджер",
  });
  assert.equal(review.decision,"APPROVED");
  assert.ok(calls.some(sql=>sql.includes("INSERT INTO content_operator_reviews")));
});

test("content studio selects exactly one version for an object", async () => {
  const calls: Array<{sql:string;params?:unknown[]}> = [];
  const client = {
    async query(sql:string,params?:unknown[]) {
      calls.push({sql,params});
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
  assert.equal(await store.selectVersion("property-a","version-b"),true);
  assert.equal(calls[0]?.sql,"BEGIN");
  assert.match(calls[1]?.sql ?? "",/property_id=\$2 FOR UPDATE/);
  assert.match(calls[2]?.sql ?? "",/SET is_selected=false WHERE property_id=\$1/);
  assert.match(calls[3]?.sql ?? "",/SET is_selected=true WHERE id=\$1 AND property_id=\$2/);
  assert.equal(calls[4]?.sql,"COMMIT");
});

test("content studio refuses selecting a version belonging to another property", async () => {
  const calls:string[]=[];
  const client = {
    async query(sql:string) { calls.push(sql); return {rows:[],rowCount:0}; },
    release() {},
  };
  const db = { async query() { return {rows:[],rowCount:0}; }, async connect() { return client; } };
  const store = new PostgresContentStudioStore(db);
  assert.equal(await store.selectVersion("property-a","version-from-b"),false);
  assert.deepEqual(calls,["BEGIN","SELECT id FROM content_versions WHERE id=$1 AND property_id=$2 FOR UPDATE","ROLLBACK"]);
});


test("content studio persists passport version and claim evidence provenance with every generated draft", async () => {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const client = {
    async query(sql: string, params?: unknown[]) {
      calls.push({ sql, params });
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const db = {
    async query(sql: string, params?: unknown[]) { calls.push({ sql, params }); return { rows: [], rowCount: 0 }; },
    async connect() { return client; },
  };
  const store = new PostgresContentStudioStore(db);
  const property: Property = {
    id: "33333333-3333-4333-8333-333333333333", propertyType: "apartment", status: "UNKNOWN",
    rooms: 1, areaM2: 38.6, priceKopecks: 625_000_000 as Property["priceKopecks"], features: [], advantages: [],
    disadvantages: [], infrastructureFacts: [], transportFacts: [], targetAudiences: [],
    provenance: { fixture: { source: "operator", sourceRecordId: "SYN-SUV-001", observedAt: "2026-12-18T20:00:00.000Z" } },
    createdAt: "2026-12-18T20:00:00.000Z", updatedAt: "2026-12-18T20:00:00.000Z",
  };
  const claims: ContentVersion["claims"] = [{
    claim: "Общая площадь — 38,6 м²",
    provenance: {
      passportId: "passport-synthetic-suv-001",
      passportVersion: 4,
      sourceRecordId: "fact-suv-area",
      evidenceReference: "artifact:synthetic-evidence-suv-area",
      passportSubjectId: "lot-suv-001",
      source: "operator" as const,
      observedAt: "2026-12-18T20:00:00.000Z",
    },
  }];
  const version: ContentVersion = {
    id: "44444444-4444-4444-8444-444444444444", propertyId: property.id,
    title: "Тестовый заголовок", description: "Тестовое описание", sellingPoints: [],
    claims, generator: {
      provider: "openai", model: "test-model", promptVersion: "synthetic-passport-v1",
    },
    complianceStatus: "REVIEW" as const, createdAt: "2026-12-18T20:01:00.000Z",
  };

  assert.equal(await store.saveDraft(property, [version]), true);
  const insert = calls.find((call) => call.sql.includes("INSERT INTO content_versions"));
  assert.ok(insert, "generated content version must be inserted");
  assert.deepEqual(JSON.parse(String(insert.params?.[7])), claims);
  assert.deepEqual(JSON.parse(String(insert.params?.[8])), version.generator);
  assert.equal(insert.params?.[9], "REVIEW");
  assert.equal(calls.at(-1)?.sql, "COMMIT");
});


test("content studio records and lists append-only critic feedback", async () => {
  const calls: Array<{sql:string;params?:unknown[]}> = [];
  const feedbackRow = {
    id:"33333333-3333-4333-8333-333333333333",
    content_version_id:"22222222-2222-4222-8222-222222222222",
    issue_code:"angle_buyer_goal_supports_investment_angle",
    route:"BUYER_STRATEGY",severity:"REVIEW",excerpt:"Это инвестиция",
    reason:"Угол не совпадает с задачей покупателя.",
    suggested_action:"Верните аргументацию к Buyer Brief.",
    decision:"REJECTED",rationale:"Покупатель ищет первое жильё, а не инвестиционный актив.",
    reviewer_label:"Оператор",recorded_at:new Date("2026-12-19T10:00:00.000Z"),
  };
  const db = {
    async query(sql:string,params?:unknown[]) {
      calls.push({sql,params});
      if (sql.includes("SELECT * FROM content_critic_feedback")) return {rows:[feedbackRow],rowCount:1};
      return {rows:[],rowCount:1};
    },
    async connect() { throw new Error("not used"); },
  };
  const store = new PostgresContentStudioStore(db);
  const created = await store.recordCriticFeedback({
    contentVersionId:feedbackRow.content_version_id,
    issueCode:feedbackRow.issue_code,
    route:"BUYER_STRATEGY",
    severity:"REVIEW",
    excerpt:feedbackRow.excerpt,
    reason:feedbackRow.reason,
    suggestedAction:feedbackRow.suggested_action,
    decision:"REJECTED",
    rationale:feedbackRow.rationale,
    reviewerLabel:"Оператор",
  });
  assert.match(created.id,/^[0-9a-f-]{36}$/);
  assert.equal(created.contentVersionId,feedbackRow.content_version_id);
  assert.match(calls[0]?.sql ?? "",/INSERT INTO content_critic_feedback/);
  const listed = await store.listCriticFeedback(feedbackRow.content_version_id);
  assert.equal(listed.length,1);
  assert.equal(listed[0]?.decision,"REJECTED");
  assert.equal(listed[0]?.route,"BUYER_STRATEGY");
  assert.equal(listed[0]?.rationale,feedbackRow.rationale);
  assert.match(calls[1]?.sql ?? "",/ORDER BY recorded_at DESC/);
});


test("content studio only surfaces repeated critic feedback as human-review candidates", async () => {
  const calls: Array<{sql:string;params?:unknown[]}> = [];
  const db = {
    async query(sql:string,params?:unknown[]) {
      calls.push({sql,params});
      return {rows:[{
        issue_code:"angle_buyer_goal_supports_investment_angle",
        route:"BUYER_STRATEGY",
        total_count:3,
        accepted_count:2,
        rejected_count:1,
        distinct_content_versions:2,
        latest_recorded_at:new Date("2026-12-19T10:00:00.000Z"),
        sample_rationales:["Сценарий покупателя — первое жильё.","Верно: аргумент не соответствует Buyer Brief."],
        suggested_action:"Верните аргументацию к Buyer Brief.",
      }],rowCount:1};
    },
    async connect() { throw new Error("not used"); },
  };
  const store = new PostgresContentStudioStore(db);
  const patterns = await store.listCriticFeedbackPatterns();
  assert.equal(patterns.length,1);
  assert.equal(patterns[0]?.patternStatus,"ACCEPTED_PATTERN_CANDIDATE");
  assert.equal(patterns[0]?.totalCount,3);
  assert.equal(patterns[0]?.distinctContentVersions,2);
  assert.equal(patterns[0]?.sampleRationales.length,2);
  assert.match(calls[0]?.sql ?? "",/HAVING COUNT\(\*\) >= 3 AND COUNT\(DISTINCT content_version_id\) >= 2/);
});
