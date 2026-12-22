import assert from "node:assert/strict";
import test from "node:test";
import type { AvitoConfig } from "../src/integrations/avito/config.js";
import { AvitoReadOnlyApi } from "../src/integrations/avito/read-only-api.js";

const config: AvitoConfig = {
  baseUrl: "https://api.avito.ru",
  clientId: "test-id",
  clientSecret: "test-secret",
  timeoutMs: 5000,
  statsMinIntervalMs: 0,
};

function uploadFixture(status: string = "success_warning") {
  return {
    upload_id: 1234567890,
    status,
    source: "OpenAPI",
    started_at: "2026-12-22T08:42:00+03:00",
    feed_urls: [{ name: "new-build-batch", url: "https://feeds.example.test/opaque/feed.xml" }],
    events: [{ code: 600, type: "warning", description: "Test warning" }],
    stats: {
      count: 2,
      slug: "sections_stats",
      title: "Обработано объявлений",
      sections: [
        { count: 1, slug: "error", title: "Не удалось опубликовать", sections: [
          { count: 1, slug: "error_params", title: "Ошибки описания" },
        ] },
        { count: 1, slug: "successful", title: "Успешно опубликовано", sections: [] },
      ],
    },
  };
}

function itemFixture() {
  return {
    ad_id: "passport-1:lot-101",
    avito_id: null,
    avito_status: null,
    avito_date_end: null,
    feed_name: "new-build-batch",
    url: null,
    section: { slug: "error_params", title: "Ошибки описания" },
    messages: [{
      code: 4012,
      title: "Не указана цена",
      description: "Для недвижимости поле price обязательно.",
      type: "error",
      updated_at: "2026-12-22T08:42:05+03:00",
    }],
  };
}

function fakeFetch(handler: (url: string, init?: RequestInit) => Promise<Response>): typeof fetch {
  return (async (input, init) => {
    const url = String(input);
    if (url.endsWith("/token")) {
      return new Response(JSON.stringify({ access_token: "test-token", expires_in: 3600 }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    }
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer test-token");
    return handler(url, init);
  }) as typeof fetch;
}

test("Autoload v4 upload history uses bounded pagination and RFC3339 date filters", async () => {
  let requestedUrl = "";
  const api = new AvitoReadOnlyApi(config, fakeFetch(async (url) => {
    requestedUrl = url;
    return new Response(JSON.stringify({
      uploads: [uploadFixture()],
      meta: { page: 2, pages: 4, perPage: 10, total: 37 },
    }), { status: 200, headers: { "content-type": "application/json" } });
  }));

  const result = await api.autoloadUploads({
    perPage: 10,
    page: 2,
    dateFrom: "2026-12-01T00:00:00Z",
    dateTo: "2026-12-22T23:59:59Z",
  });

  const url = new URL(requestedUrl);
  assert.equal(url.pathname, "/autoload/v4/uploads");
  assert.equal(url.searchParams.get("perPage"), "10");
  assert.equal(url.searchParams.get("page"), "2");
  assert.equal(url.searchParams.get("dateFrom"), "2026-12-01T00:00:00Z");
  assert.equal(url.searchParams.get("dateTo"), "2026-12-22T23:59:59Z");
  assert.equal(result.uploads[0]?.uploadId, 1234567890);
  assert.equal(result.uploads[0]?.status, "success_warning");
  assert.equal(result.uploads[0]?.raw.upload_id, 1234567890);
  assert.equal(result.uploads[0]?.stats.sections?.[0]?.sections?.[0]?.slug, "error_params");
  assert.equal(result.meta.total, 37);
});

test("Autoload v4 current and last-successful item readers parse per-lot status and messages", async () => {
  const calls: string[] = [];
  const api = new AvitoReadOnlyApi(config, fakeFetch(async (url) => {
    calls.push(url);
    if (url.includes("/current/items")) {
      return new Response(JSON.stringify({
        items: [itemFixture()],
        meta: { page: 1, pages: 1, perPage: 20, total: 1 },
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (url.includes("/last_successful/items")) {
      return new Response(JSON.stringify({
        items: [{ ...itemFixture(), avito_id: 99887766, avito_status: "active", url: "https://www.avito.ru/item/99887766" }],
        meta: { page: 1, pages: 1, perPage: 100, total: 1 },
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error("unexpected request " + url);
  }));

  const current = await api.autoloadCurrentUploadItems({ query: "passport-1:lot-101", sections: "error_params", perPage: 20 });
  const successful = await api.autoloadLastSuccessfulUploadItems({ perPage: 100 });

  assert.equal(new URL(calls[0]!).searchParams.get("query"), "passport-1:lot-101");
  assert.equal(new URL(calls[0]!).searchParams.get("sections"), "error_params");
  assert.equal(current.items[0]?.adId, "passport-1:lot-101");
  assert.equal(current.items[0]?.messages[0]?.code, 4012);
  assert.equal(current.items[0]?.messages[0]?.type, "error");
  assert.equal(current.items[0]?.avitoId, null);
  assert.equal(current.items[0]?.raw.ad_id, "passport-1:lot-101");
  assert.equal(successful.items[0]?.avitoId, 99887766);
  assert.equal(successful.items[0]?.avitoStatus, "active");
});

test("Autoload v4 current upload parses terminal and in-progress status shapes", async () => {
  const api = new AvitoReadOnlyApi(config, fakeFetch(async () =>
    new Response(JSON.stringify(uploadFixture("processing")), {
      status: 200, headers: { "content-type": "application/json" },
    })
  ));
  const current = await api.autoloadCurrentUpload();
  assert.equal(current.status, "processing");
  assert.equal(current.feedUrls[0]?.name, "new-build-batch");
  assert.equal(current.startedAt, "2026-12-22T08:42:00+03:00");
});

test("Autoload v4 parsers fail closed on unknown status and malformed response data", async () => {
  const unknownStatus = new AvitoReadOnlyApi(config, fakeFetch(async () =>
    new Response(JSON.stringify(uploadFixture("queued")), {
      status: 200, headers: { "content-type": "application/json" },
    })
  ));
  await assert.rejects(() => unknownStatus.autoloadCurrentUpload(), /Unknown Autoload upload status/);

  const malformedItems = new AvitoReadOnlyApi(config, fakeFetch(async () =>
    new Response(JSON.stringify({
      items: [{ ...itemFixture(), avito_status: "pending" }],
      meta: { page: 1, pages: 1, perPage: 20, total: 1 },
    }), { status: 200, headers: { "content-type": "application/json" } })
  ));
  await assert.rejects(() => malformedItems.autoloadCurrentUploadItems(), /Unknown Autoload Avito item status/);
});

test("Autoload v4 query bounds are validated before network requests", async () => {
  let apiCalls = 0;
  const api = new AvitoReadOnlyApi(config, fakeFetch(async () => {
    apiCalls += 1;
    return new Response("{}", { status: 200 });
  }));
  await assert.rejects(() => api.autoloadUploads({ perPage: 51 }), /perPage/);
  await assert.rejects(() => api.autoloadCurrentUploadItems({ perPage: 101 }), /perPage/);
  await assert.rejects(() => api.autoloadUploads({ dateFrom: "2026-12-22T00:00:00Z", dateTo: "2026-12-01T00:00:00Z" }), /dateFrom/);
  await assert.rejects(() => api.autoloadUploads({ dateFrom: "2026-12-22" }), /RFC3339/);
  await assert.rejects(() => api.autoloadUploads({ dateFrom: "2026-12-22T00:00:00" }), /RFC3339/);
  assert.equal(apiCalls, 0);
});
