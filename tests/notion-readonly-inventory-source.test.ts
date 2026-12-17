import assert from "node:assert/strict";
import test from "node:test";
import { NotionReadOnlyClient, NOTION_API_VERSION } from "../src/infrastructure/notion/notion-readonly-client.js";
import { readNotionDataSourceSnapshot } from "../src/infrastructure/notion/notion-inventory-source.js";

const DATA_SOURCE_ID = "11111111-1111-4111-8111-111111111111";
const PROPERTY_ID = "22222222-2222-4222-8222-222222222222";

function response(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } });
}

test("Notion client pins API version and uses only the fixed HTTPS origin", async () => {
  let observedUrl = "";
  let observedVersion = "";
  const client = new NotionReadOnlyClient({
    token: "secret-test-token",
    minRequestIntervalMs: 0,
    fetchImpl: async (input, init) => {
      observedUrl = String(input);
      observedVersion = new Headers(init?.headers).get("Notion-Version") ?? "";
      return response({ object: "data_source", properties: {} });
    },
  });
  await client.retrieveDataSource(DATA_SOURCE_ID);
  assert.equal(observedUrl, `https://api.notion.com/v1/data_sources/${DATA_SOURCE_ID}`);
  assert.equal(observedVersion, NOTION_API_VERSION);
  assert.equal(NOTION_API_VERSION, "2026-12-01");
});

test("snapshot reader resolves property IDs from schema and paginates completely", async () => {
  const requests: Array<{ url: string; body?: Record<string, unknown> }> = [];
  let queryCount = 0;
  const client = new NotionReadOnlyClient({
    token: "secret-test-token",
    minRequestIntervalMs: 0,
    fetchImpl: async (input, init) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
      requests.push({ url, body });
      if (url.endsWith(`/v1/data_sources/${DATA_SOURCE_ID}`)) {
        return response({
          object: "data_source",
          properties: {
            object_title: { id: "title", type: "title" },
            source_namespace: { id: "namespace-id", type: "rich_text" },
            source_record_id: { id: "source-id", type: "rich_text" },
          },
        });
      }
      queryCount += 1;
      if (queryCount === 1) {
        return response({
          results: [{ id: PROPERTY_ID, last_edited_time: "2026-12-17T10:00:00.000Z", properties: { object_title: { title: [] } } }],
          has_more: true,
          next_cursor: "cursor-1",
        });
      }
      return response({
        results: [{ id: "33333333-3333-4333-8333-333333333333", last_edited_time: "2026-12-17T10:01:00.000Z", properties: { object_title: { title: [] } } }],
        has_more: false,
        next_cursor: null,
      });
    },
  });

  const snapshot = await readNotionDataSourceSnapshot(client, {
    dataSourceId: DATA_SOURCE_ID,
    sourceKey: "agency-notion",
    scopeKey: "properties",
    requiredProperties: ["object_title", "source_namespace", "source_record_id"],
  });

  assert.equal(snapshot.readStatus, "COMPLETE");
  assert.equal(snapshot.consistencyStatus, "UNVERIFIED");
  assert.equal(snapshot.pagesRead, 2);
  assert.equal(snapshot.recordsSeen, 2);
  assert.equal(snapshot.schema.length, 3);
  assert.ok(snapshot.schemaFingerprint.length > 0);
  const queryBodies = requests.filter(request => request.body).map(request => request.body!);
  assert.deepEqual(queryBodies[0]?.filter_properties, ["title", "namespace-id", "source-id"]);
  assert.equal(queryBodies[1]?.start_cursor, "cursor-1");
});

test("snapshot reader refuses schema drift and never guesses missing properties", async () => {
  const client = new NotionReadOnlyClient({
    token: "secret-test-token",
    minRequestIntervalMs: 0,
    fetchImpl: async () => response({
      object: "data_source",
      properties: { object_title: { id: "title", type: "title" } },
    }),
  });
  await assert.rejects(() => readNotionDataSourceSnapshot(client, {
    dataSourceId: DATA_SOURCE_ID,
    sourceKey: "agency-notion",
    scopeKey: "properties",
    requiredProperties: ["object_title", "source_record_id"],
  }), /notion_required_properties_missing/);
});

test("snapshot reader marks capped pagination INCOMPLETE instead of advancing completeness", async () => {
  const client = new NotionReadOnlyClient({
    token: "secret-test-token",
    minRequestIntervalMs: 0,
    fetchImpl: async input => {
      if (String(input).endsWith(`/v1/data_sources/${DATA_SOURCE_ID}`)) {
        return response({ object: "data_source", properties: { title: { id: "title", type: "title" } } });
      }
      return response({
        results: [{ id: PROPERTY_ID, last_edited_time: "2026-12-17T10:00:00.000Z", properties: { title: { title: [] } } }],
        has_more: true,
        next_cursor: "cursor-next",
      });
    },
  });
  const snapshot = await readNotionDataSourceSnapshot(client, {
    dataSourceId: DATA_SOURCE_ID,
    sourceKey: "agency-notion",
    scopeKey: "properties",
    requiredProperties: ["title"],
    maxPages: 1,
  });
  assert.equal(snapshot.readStatus, "INCOMPLETE");
  assert.equal(snapshot.consistencyStatus, "UNVERIFIED");
  assert.deepEqual(snapshot.warnings, ["page_limit_reached"]);
});

test("snapshot reader marks exact record-limit boundary incomplete even when API says has_more=false", async () => {
  const client = new NotionReadOnlyClient({
    token: "secret-test-token",
    minRequestIntervalMs: 0,
    fetchImpl: async input => {
      if (String(input).endsWith(`/v1/data_sources/${DATA_SOURCE_ID}`)) {
        return response({ object: "data_source", properties: { title: { id: "title", type: "title" } } });
      }
      return response({
        results: [{ id: PROPERTY_ID, last_edited_time: "2026-12-17T10:00:00.000Z", properties: { title: { title: [] } } }],
        has_more: false,
        next_cursor: null,
      });
    },
  });
  const snapshot = await readNotionDataSourceSnapshot(client, {
    dataSourceId: DATA_SOURCE_ID,
    sourceKey: "agency-notion",
    scopeKey: "properties",
    requiredProperties: ["title"],
    maxRecords: 1,
  });
  assert.equal(snapshot.readStatus, "INCOMPLETE");
  assert.deepEqual(snapshot.warnings, ["record_limit_boundary_reached"]);
});


test("snapshot reader marks a snapshot incomplete when the wall-clock budget expires", async () => {
  const client = new NotionReadOnlyClient({
    token: "secret-test-token",
    minRequestIntervalMs: 0,
    fetchImpl: async input => {
      if (String(input).endsWith(`/v1/data_sources/${DATA_SOURCE_ID}`)) {
        return response({ object: "data_source", properties: { title: { id: "title", type: "title" } } });
      }
      await new Promise(resolve => setTimeout(resolve, 10));
      return response({
        results: [{ id: PROPERTY_ID, last_edited_time: "2026-12-17T10:00:00.000Z", properties: { title: { title: [] } } }],
        has_more: true,
        next_cursor: "cursor-2",
      });
    },
  });
  const snapshot = await readNotionDataSourceSnapshot(client, {
    dataSourceId: DATA_SOURCE_ID,
    sourceKey: "agency-notion",
    scopeKey: "properties",
    requiredProperties: ["title"],
    maxElapsedMs: 5,
  });
  assert.equal(snapshot.readStatus, "INCOMPLETE");
  assert.ok(snapshot.warnings.includes("snapshot_time_limit_reached"));
});


test("snapshot reader marks schema changes during pagination incomplete", async () => {
  let schemaReads = 0;
  const client = new NotionReadOnlyClient({
    token: "secret-test-token",
    minRequestIntervalMs: 0,
    fetchImpl: async input => {
      if (String(input).endsWith(`/v1/data_sources/${DATA_SOURCE_ID}`)) {
        schemaReads += 1;
        return response({
          object: "data_source",
          properties: { title: { id: schemaReads === 1 ? "title-v1" : "title-v2", type: "title" } },
        });
      }
      return response({
        results: [{ id: PROPERTY_ID, last_edited_time: "2026-12-17T10:00:00.000Z", properties: { title: { title: [] } } }],
        has_more: false,
        next_cursor: null,
      });
    },
  });
  const snapshot = await readNotionDataSourceSnapshot(client, {
    dataSourceId: DATA_SOURCE_ID,
    sourceKey: "agency-notion",
    scopeKey: "properties",
    requiredProperties: ["title"],
  });
  assert.equal(schemaReads, 2);
  assert.equal(snapshot.readStatus, "INCOMPLETE");
  assert.ok(snapshot.warnings.includes("schema_changed_during_read"));
});

test("snapshot reader rejects duplicate property IDs in the discovered schema", async () => {
  const client = new NotionReadOnlyClient({
    token: "secret-test-token",
    minRequestIntervalMs: 0,
    fetchImpl: async () => response({
      object: "data_source",
      properties: {
        title: { id: "duplicate-id", type: "title" },
        address: { id: "duplicate-id", type: "rich_text" },
      },
    }),
  });
  await assert.rejects(() => readNotionDataSourceSnapshot(client, {
    dataSourceId: DATA_SOURCE_ID,
    sourceKey: "agency-notion",
    scopeKey: "properties",
    requiredProperties: ["title", "address"],
  }), /notion_schema_duplicate_property_id/);
});
