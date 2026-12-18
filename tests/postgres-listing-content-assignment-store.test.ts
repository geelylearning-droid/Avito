import assert from "node:assert/strict";
import test from "node:test";
import { PostgresListingContentAssignmentStore } from "../src/infrastructure/db/postgres-listing-content-assignment-store.js";

test("listing content assignment closes the old period and opens a new one atomically", async () => {
  const calls: Array<{sql:string;params?:unknown[]}> = [];
  const client = {
    async query(sql:string,params?:unknown[]) {
      calls.push({sql,params});
      if (sql.includes("FROM content_studio_users")) return {rows:[{id:"employee-1",role:"reviewer"}]};
      if (sql.includes("FROM content_studio_property_grants")) return {rows:[{user_id:"employee-1"}]};
      if (sql.includes("FROM properties")) return {rows:[{id:"property-1"}]};
      if (sql.includes("SELECT property_id FROM listings")) return {rows:[{property_id:"property-1"}]};
      if (sql.includes("SELECT property_id FROM content_versions")) return {rows:[{property_id:"property-1"}]};
      if (sql.includes("SELECT id,content_version_id,starts_at")) return {rows:[{id:"assignment-old",content_version_id:"version-old",starts_at:"2026-11-01T00:00:00.000Z"}]};
      if (sql.includes("INSERT INTO listing_content_assignments")) return {rows:[{id:"assignment-new",starts_at:"2026-11-08T12:00:00.000Z"}]};
      return {rows:[],rowCount:1};
    },
    release() {},
  };
  const db = {async query(){return {rows:[]};},async connect(){return client;}};
  const store = new PostgresListingContentAssignmentStore(db);
  const result = await store.assignVersion({propertyId:"property-1",listingId:"listing-1",contentVersionId:"version-new",assignedAt:"2026-11-08T12:00:00.000Z",actorUserId:"employee-1"});
  assert.deepEqual(result,{id:"assignment-new",startsAt:"2026-11-08T12:00:00.000Z",alreadyActive:false});
  assert.equal(calls[0]?.sql,"BEGIN");
  assert.match(calls[1]?.sql ?? "",/content_studio_users.*FOR SHARE/);
  assert.match(calls[2]?.sql ?? "",/content_studio_property_grants.*FOR SHARE/);
  assert.match(calls[3]?.sql ?? "",/FROM properties.*FOR SHARE/);
  assert.match(calls[4]?.sql ?? "",/FROM listings.*FOR UPDATE/);
  assert.match(calls[5]?.sql ?? "",/FROM content_versions.*FOR SHARE/);
  assert.match(calls[7]?.sql ?? "",/UPDATE listing_content_assignments SET ends_at/);
  assert.match(calls[8]?.sql ?? "",/INSERT INTO listing_content_assignments/);
  assert.equal(calls.at(-1)?.sql,"COMMIT");
});

test("listing content assignment rejects a version from another property", async () => {
  const calls:string[] = [];
  const client = {
    async query(sql:string) {
      calls.push(sql);
      if (sql.includes("FROM content_studio_users")) return {rows:[{id:"employee-1",role:"reviewer"}]};
      if (sql.includes("FROM content_studio_property_grants")) return {rows:[{user_id:"employee-1"}]};
      if (sql.includes("FROM properties")) return {rows:[{id:"property-1"}]};
      if (sql.includes("SELECT property_id FROM listings")) return {rows:[{property_id:"property-1"}]};
      if (sql.includes("SELECT property_id FROM content_versions")) return {rows:[{property_id:"property-2"}]};
      return {rows:[]};
    },
    release() {},
  };
  const db = {async query(){return {rows:[]};},async connect(){return client;}};
  const store = new PostgresListingContentAssignmentStore(db);
  await assert.rejects(
    () => store.assignVersion({propertyId:"property-1",listingId:"listing-1",contentVersionId:"version-2",assignedAt:"2026-11-08T12:00:00.000Z",actorUserId:"employee-1"}),
    /не относится/,
  );
  assert.deepEqual(calls,[
    "BEGIN",
    "SELECT id::text,role FROM content_studio_users WHERE id=$1::uuid AND is_active=true FOR SHARE",
    "SELECT user_id FROM content_studio_property_grants WHERE user_id=$1::uuid AND property_id=$2::uuid FOR SHARE",
    "SELECT id FROM properties WHERE id=$1::uuid FOR SHARE",
    "SELECT property_id FROM listings WHERE id=$1 AND platform='avito' FOR UPDATE",
    "SELECT property_id FROM content_versions WHERE id=$1 FOR SHARE",
    "ROLLBACK",
  ]);
});

test("listing content performance separates Avito windows and CRM events", async () => {
  let captured = "";
  const db = {
    async query(sql:string) {
      captured = sql;
      return {rows:[{
        assignment_id:"assignment-1",listing_id:"listing-1",content_version_id:"version-1",
        title:"Заголовок",starts_at:"2026-11-01T00:00:00.000Z",ends_at:null,
        eligible_metric_windows:2,excluded_boundary_windows:1,impressions:"1000",
        views:"100",contacts:"12",spend_kopecks:"35000",crm_events:3,crm_contacts:3,qualified_leads:1,
        responded_contacts:2,avg_first_response_seconds:"180",
      }]};
    },
    async connect() { throw new Error("not used"); },
  };
  const store = new PostgresListingContentAssignmentStore(db);
  const [row] = await store.listPerformance("listing-1");
  assert.match(captured,/w\.window_from >= a\.starts_at/);
  assert.match(captured,/w\.source='avito'/);
  assert.match(captured,/e\.source='crm'/);
  assert.equal(row?.eligibleMetricWindows,2);
  assert.equal(row?.excludedBoundaryWindows,1);
  assert.equal(row?.viewToContactRate,0.12);
  assert.equal(row?.crmContacts,3);
  assert.equal(row?.qualifiedLeads,1);
  assert.equal(row?.respondedContacts,2);
  assert.equal(row?.avgFirstResponseSeconds,180);
  assert.equal(row?.responseCoverage,2/3);
});


test("listing picker excludes drafts and listings without an Avito external id", async () => {
  let captured = "";
  const db = {
    async query(sql:string) {
      captured = sql;
      return {rows:[{id:"listing-live",external_item_id:"123456",state:"ACTIVE"}]};
    },
    async connect() { throw new Error("not used"); },
  };
  const store = new PostgresListingContentAssignmentStore(db);
  const rows = await store.listListings("property-1");
  assert.match(captured,/external_item_id IS NOT NULL/);
  assert.match(captured,/state IN \('PUBLISHED','ACTIVE','PROMOTED','EXPIRING'\)/);
  assert.equal(rows.length,1);
  assert.equal(rows[0]?.externalItemId,"123456");
});
