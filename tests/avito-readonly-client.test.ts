import assert from "node:assert/strict";
import test from "node:test";
import type { AvitoConfig } from "../src/integrations/avito/config.js";
import { AvitoReadOnlyClient } from "../src/integrations/avito/client.js";
import { AvitoReadOnlyApi } from "../src/integrations/avito/read-only-api.js";

const config: AvitoConfig = {
  baseUrl: "https://api.avito.ru",
  clientId: "test-id",
  clientSecret: "test-secret",
  timeoutMs: 5000,
  statsMinIntervalMs: 0,
};

test("account identity uses OAuth then account/self", async () => {
  const calls: string[] = [];

  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push(`${init?.method ?? "GET"} ${url}`);

    if (url.endsWith("/token")) {
      return new Response(
        JSON.stringify({ access_token: "test-token", expires_in: 3600 }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    assert.equal(init?.method, "GET");
    assert.equal(
      new Headers(init?.headers).get("authorization"),
      "Bearer test-token",
    );

    return new Response(JSON.stringify({ id: 12345 }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  const client = new AvitoReadOnlyClient(config, fakeFetch);
  const account = await client.getAccountIdentity();

  assert.equal(account.id, 12345);
  assert.deepEqual(calls, [
    "POST https://api.avito.ru/token",
    "GET https://api.avito.ru/core/v1/accounts/self",
  ]);
});

test("401 refreshes token once and retries once", async () => {
  let tokenCalls = 0;
  let accountCalls = 0;

  const fakeFetch: typeof fetch = async (input) => {
    const url = String(input);

    if (url.endsWith("/token")) {
      tokenCalls += 1;
      return new Response(
        JSON.stringify({
          access_token: `test-token-${tokenCalls}`,
          expires_in: 3600,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    accountCalls += 1;
    if (accountCalls === 1) {
      return new Response("unauthorized", { status: 401 });
    }

    return new Response(JSON.stringify({ id: 7 }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  const client = new AvitoReadOnlyClient(config, fakeFetch);
  assert.equal((await client.getAccountIdentity()).id, 7);
  assert.equal(tokenCalls, 2);
  assert.equal(accountCalls, 2);
});


test("Stats v2 pagination advances offset and filters requested item ids", async () => {
  let calls = 0;
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith("/token")) {
      return new Response(JSON.stringify({ access_token: "test-token", expires_in: 3600 }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    }
    if (url.includes("/stats/v2/accounts/123/items")) {
      const body = JSON.parse(String(init?.body)) as { offset: number };
      calls += 1;
      const groupings = body.offset === 0
        ? Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, metrics: [{ slug: "views", value: 1 }] }))
        : [{ id: 2001, metrics: [{ slug: "views", value: 2 }] }];
      return new Response(JSON.stringify({ result: { groupings } }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    }
    throw new Error("unexpected request " + url);
  };

  const api = new AvitoReadOnlyApi(config, fakeFetch);
  const metrics = await api.itemStats(123, [2001], "2026-10-01", "2026-10-02");
  assert.equal(calls, 2);
  assert.deepEqual(metrics.map((m) => m.itemId), [2001]);
});


test("Stats v2 requests are throttled between pages", async () => {
  let now = 0;
  const sleeps: number[] = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith("/token")) {
      return new Response(JSON.stringify({ access_token: "test-token", expires_in: 3600 }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    }
    assert.ok(url.includes("/stats/v2/accounts/123/items"));
    const body = JSON.parse(String(init?.body)) as { offset: number };
    const groupings = body.offset === 0
      ? Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, metrics: [{ slug: "views", value: 1 }] }))
      : [{ id: 2001, metrics: [{ slug: "views", value: 2 }] }];
    return new Response(JSON.stringify({ result: { groupings } }), {
      status: 200, headers: { "content-type": "application/json" },
    });
  };

  const api = new AvitoReadOnlyApi(
    { ...config, statsMinIntervalMs: 100 },
    fakeFetch,
    async (ms) => { sleeps.push(ms); now += ms; },
    () => now,
  );
  await api.itemStats(123, [2001], "2026-10-01", "2026-10-02");
  assert.deepEqual(sleeps, [100]);
});

test("concurrent Stats v2 calls share one throttle", async () => {
  let now = 0;
  const sleeps: number[] = [];
  let statsCalls = 0;
  const fakeFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/token")) {
      return new Response(JSON.stringify({ access_token: "test-token", expires_in: 3600 }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    }
    assert.ok(url.includes("/stats/v2/accounts/123/items"));
    statsCalls += 1;
    return new Response(JSON.stringify({
      result: { groupings: [{ id: 2001, metrics: [{ slug: "views", value: statsCalls }] }] },
    }), { status: 200, headers: { "content-type": "application/json" } });
  };

  const api = new AvitoReadOnlyApi(
    { ...config, statsMinIntervalMs: 100 },
    fakeFetch,
    async (ms) => { sleeps.push(ms); now += ms; },
    () => now,
  );
  await Promise.all([
    api.itemStats(123, [2001], "2026-10-01", "2026-10-02"),
    api.itemStats(123, [2001], "2026-10-01", "2026-10-02"),
  ]);
  assert.equal(statsCalls, 2);
  assert.deepEqual(sleeps, [100]);
});

test("read-only Avito API retries transient 503 responses, without stats throttling", async () => {
  let accountCalls = 0;
  const fakeFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/token")) {
      return new Response(JSON.stringify({ access_token: "test-token", expires_in: 3600 }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    }
    accountCalls += 1;
    if (accountCalls < 3) return new Response("temporary", { status: 503 });
    return new Response(JSON.stringify({ resources: [{ id: 77 }], meta: { pages: 1 } }), {
      status: 200, headers: { "content-type": "application/json" },
    });
  };

  const api = new AvitoReadOnlyApi(config, fakeFetch);
  const page = await api.readPage(1);
  assert.equal(page.items[0]?.externalItemId, "77");
  assert.equal(accountCalls, 3);
});


test("Autoload JSON catalogs use only the configured HTTPS endpoint and return bounded unknown JSON", async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith("/token")) {
      return new Response(JSON.stringify({ access_token: "test-token", expires_in: 3600 }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ values: [{ value: "fixture-value" }] }), {
      status: 200, headers: { "content-type": "application/json" },
    });
  };
  const api = new AvitoReadOnlyApi(config, fakeFetch);
  const result = await api.autoloadJsonCatalog(
    "https://api.avito.ru/autoload/v1/user-docs/node/realty/field/123/values-json",
  );
  assert.deepEqual(result, { values: [{ value: "fixture-value" }] });
  const catalogCall = calls.find((call) => call.url.includes("/values-json"));
  assert.ok(catalogCall);
  assert.equal(catalogCall.init?.redirect, "error");
  assert.equal(catalogCall.init?.cache, "no-store");
  assert.equal(new Headers(catalogCall.init?.headers).get("authorization"), "Bearer test-token");
});

test("Autoload JSON catalog rejects untrusted origins and paths before OAuth", async () => {
  let calls = 0;
  const fakeFetch: typeof fetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ access_token: "test-token", expires_in: 3600 }), {
      status: 200, headers: { "content-type": "application/json" },
    });
  };
  const api = new AvitoReadOnlyApi(config, fakeFetch);
  await assert.rejects(
    api.autoloadJsonCatalog("https://attacker.example/autoload/v1/user-docs/node/x/field/1/values-json"),
    /outside the allowed endpoint/,
  );
  await assert.rejects(
    api.autoloadJsonCatalog("https://api.avito.ru/autoload/v1/user-docs/node/x/field/1/values-json?redirect=https://attacker.example"),
    /outside the allowed endpoint/,
  );
  await assert.rejects(
    api.autoloadJsonCatalog("https://api.avito.ru/autoload/v1/user-docs/node/%2Fattacker/field/1/values-json"),
    /Invalid Avito Autoload JSON catalog category path/,
  );
  assert.equal(calls, 0);
});

test("Autoload JSON catalog rejects responses larger than 1 MiB", async () => {
  const fakeFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/token")) {
      return new Response(JSON.stringify({ access_token: "test-token", expires_in: 3600 }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    }
    return new Response("{}", {
      status: 200,
      headers: { "content-type": "application/json", "content-length": String(1_048_577) },
    });
  };
  const api = new AvitoReadOnlyApi(config, fakeFetch);
  await assert.rejects(
    api.autoloadJsonCatalog("https://api.avito.ru/autoload/v1/user-docs/node/x/field/1/values-json"),
    /exceeds the 1 MiB limit/,
  );
});
