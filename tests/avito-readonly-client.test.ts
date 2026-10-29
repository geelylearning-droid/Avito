import assert from "node:assert/strict";
import test from "node:test";
import type { AvitoConfig } from "../src/integrations/avito/config.js";
import { AvitoReadOnlyClient } from "../src/integrations/avito/client.js";

const config: AvitoConfig = {
  baseUrl: "https://api.avito.ru",
  clientId: "test-id",
  clientSecret: "test-secret",
  timeoutMs: 5000,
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
