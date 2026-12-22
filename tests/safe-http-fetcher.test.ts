import { HostRateLimiter } from "../src/integrations/property-collector/host-rate-limiter.js";
import type { CachedPublicResponse } from "../src/infrastructure/db/postgres-property-research-store.js";
import assert from "node:assert/strict";
import test from "node:test";
import {
  fetchPublicHtml,
  isPublicIpAddress,
  validatePublicHttpUrl,
  type RawHttpResponse,
  type ResolvedPublicAddress,
} from "../src/integrations/property-collector/safe-http-fetcher.js";

const publicV4: ResolvedPublicAddress[] = [{ address: "93.184.216.34", family: 4 }];

function response(overrides: Partial<RawHttpResponse> = {}): RawHttpResponse {
  return {
    statusCode: 200,
    headers: { "content-type": "text/html; charset=utf-8" },
    body: "<html><title>ЖК Example</title></html>",
    ...overrides,
  };
}

test("classifies private, reserved and public IP address ranges", () => {
  for (const address of [
    "0.0.0.0", "10.1.2.3", "100.64.0.1", "127.0.0.1", "169.254.1.1",
    "172.16.0.1", "192.168.1.1", "198.18.0.1", "203.0.113.8", "224.0.0.1",
    "::", "::1", "fc00::1", "fd12::1", "fe80::1", "ff02::1", "2001:db8::1", "::ffff:127.0.0.1",
  ]) {
    assert.equal(isPublicIpAddress(address), false, address);
  }
  assert.equal(isPublicIpAddress("93.184.216.34"), true);
  assert.equal(isPublicIpAddress("192.0.1.1"), true);
  assert.equal(isPublicIpAddress("2606:4700:4700::1111"), true);
});

test("accepts only credential-free public HTTP(S) URLs", () => {
  assert.equal(validatePublicHttpUrl("https://developer.example.org/project").protocol, "https:");
  for (const url of [
    "file:///etc/passwd",
    "ftp://developer.example.org",
    "https://user:password@developer.example.org",
    "http://localhost/admin",
    "http://service.internal",
    "http://127.0.0.1/",
    "http://192.168.1.10/",
    "http://[::1]/",
  ]) {
    assert.throws(() => validatePublicHttpUrl(url));
  }
});

test("fetches a bounded HTML page using the validated and pinned DNS addresses", async () => {
  let requestedAddress: string | undefined;
  const result = await fetchPublicHtml("https://developer.example.org/project", {
    resolveHost: async () => publicV4,
    request: async (_url, addresses) => {
      requestedAddress = addresses[0]?.address;
      return response();
    },
  });
  assert.equal(requestedAddress, "93.184.216.34");
  assert.equal(result.statusCode, 200);
  assert.equal(result.contentType, "text/html");
  assert.match(result.body, /ЖК Example/);
  assert.deepEqual(result.resolvedAddresses, ["93.184.216.34"]);
});

test("rejects DNS answers containing any private or reserved address", async () => {
  let requestCalled = false;
  await assert.rejects(() => fetchPublicHtml("https://developer.example.org", {
    resolveHost: async () => [...publicV4, { address: "10.0.0.8", family: 4 }],
    request: async () => {
      requestCalled = true;
      return response();
    },
  }), /only public addresses/i);
  assert.equal(requestCalled, false);
});

test("revalidates every redirect target and never follows a redirect into a private network", async () => {
  let requestCount = 0;
  await assert.rejects(() => fetchPublicHtml("https://developer.example.org/start", {
    resolveHost: async (hostname) => hostname === "developer.example.org"
      ? publicV4
      : [{ address: "127.0.0.1", family: 4 }],
    request: async () => {
      requestCount += 1;
      return response({
        statusCode: 302,
        headers: { location: "http://internal.example.org/private" },
        body: "",
      });
    },
  }), /only public addresses/i);
  assert.equal(requestCount, 1);
});

test("enforces redirect count and requires a Location header", async () => {
  await assert.rejects(() => fetchPublicHtml("https://developer.example.org/start", {
    maxRedirects: 0,
    resolveHost: async () => publicV4,
    request: async () => response({ statusCode: 301, headers: { location: "/next" }, body: "" }),
  }), /redirect limit/i);

  await assert.rejects(() => fetchPublicHtml("https://developer.example.org/start", {
    resolveHost: async () => publicV4,
    request: async () => response({ statusCode: 302, headers: {}, body: "" }),
  }), /Location header/i);
});

test("rejects non-HTML content, non-200 responses and compressed responses", async () => {
  await assert.rejects(() => fetchPublicHtml("https://developer.example.org", {
    resolveHost: async () => publicV4,
    request: async () => response({ headers: { "content-type": "application/pdf" } }),
  }), /HTML content types/i);

  await assert.rejects(() => fetchPublicHtml("https://developer.example.org", {
    resolveHost: async () => publicV4,
    request: async () => response({ statusCode: 403 }),
  }), /HTTP 403/i);

  await assert.rejects(() => fetchPublicHtml("https://developer.example.org", {
    resolveHost: async () => publicV4,
    request: async () => response({ headers: { "content-type": "text/html", "content-encoding": "gzip" } }),
  }), /Compressed responses/i);
});

test("enforces response byte limits and safe option values", async () => {
  await assert.rejects(() => fetchPublicHtml("https://developer.example.org", {
    maxBytes: 10,
    resolveHost: async () => publicV4,
    request: async () => response({ body: "a".repeat(11) }),
  }), /size limit/i);

  await assert.rejects(() => fetchPublicHtml("https://developer.example.org", {
    timeoutMs: 0,
    resolveHost: async () => publicV4,
    request: async () => response(),
  }), /positive safe integers/i);
});

test("public HTML fetcher waits for the optional per-host rate limiter", async () => {
  const hostLimiter = new HostRateLimiter({ minIntervalMs: 5, maxConcurrentPerHost: 1 });
  let requests = 0;
  const options = {
    hostLimiter,
    resolveHost: async () => publicV4,
    request: async () => { requests += 1; return response(); },
  };
  const first = await fetchPublicHtml("https://developer.example.org/project", options);
  const second = await fetchPublicHtml("https://developer.example.org/another-page", options);
  assert.equal(first.statusCode, 200);
  assert.equal(second.statusCode, 200);
  assert.equal(requests, 2);
});

test("public HTML fetcher releases host leases when a request fails", async () => {
  const hostLimiter = new HostRateLimiter({ minIntervalMs: 0, maxConcurrentPerHost: 1 });
  await assert.rejects(() => fetchPublicHtml("https://developer.example.org/project", {
    hostLimiter,
    resolveHost: async () => publicV4,
    request: async () => { throw new Error("network failure"); },
  }), /network failure/i);

  const retry = await fetchPublicHtml("https://developer.example.org/project", {
    hostLimiter,
    resolveHost: async () => publicV4,
    request: async () => response(),
  });
  assert.equal(retry.statusCode, 200);
});

test("preserves exact response bytes alongside decoded HTML text", async () => {
  const exactBytes = Buffer.from([0x3c, 0x68, 0x31, 0x3e, 0xc3, 0xa9, 0x3c, 0x2f, 0x68, 0x31, 0x3e]);
  const result = await fetchPublicHtml("https://developer.example.org/bytes", {
    resolveHost: async () => publicV4,
    request: async () => response({ body: exactBytes }),
  });
  assert.deepEqual(Buffer.from(result.bodyBytes), exactBytes);
  assert.equal(result.body, "<h1>é</h1>");
});

test("rejects cross-origin redirects before making a request to the redirected host", async () => {
  let requestCount = 0;
  await assert.rejects(() => fetchPublicHtml("https://developer.example.org/start", {
    allowedOrigins: ["https://developer.example.org"],
    resolveHost: async () => publicV4,
    request: async () => {
      requestCount += 1;
      return response({ statusCode: 302, headers: { location: "https://external.example.net/landing" }, body: "" });
    },
  }), /outside the configured allowed origins/i);
  assert.equal(requestCount, 1);
});

test("rejects an initial URL outside the configured allowed origins before DNS resolution", async () => {
  let dnsCalls = 0;
  await assert.rejects(() => fetchPublicHtml("https://external.example.net/", {
    allowedOrigins: ["https://developer.example.org"],
    resolveHost: async () => { dnsCalls += 1; return publicV4; },
    request: async () => response(),
  }), /outside the configured allowed origins/i);
  assert.equal(dnsCalls, 0);
});


test("uses a fresh persistent cache entry without DNS or network access", async () => {
  const cachedBody = Buffer.from("<html>cached page</html>");
  let dnsCalls = 0;
  let requestCalls = 0;
  let cacheHits = 0;
  const store = {
    getFreshResponse: async (url: string) => {
      assert.equal(url, "https://developer.example.org/project");
      return {
        url,
        statusCode: 200,
        contentType: "text/html",
        body: cachedBody,
        fetchedAt: "2026-12-21T09:00:00.000Z",
        expiresAt: "2026-12-21T15:00:00.000Z",
      };
    },
    putResponse: async () => { throw new Error("cache hit must not write"); },
  };
  const result = await fetchPublicHtml("https://developer.example.org/project#section", {
    researchStore: store,
    onCacheHit: () => { cacheHits += 1; },
    onNetworkFetch: () => { requestCalls += 1; },
    resolveHost: async () => { dnsCalls += 1; return publicV4; },
    request: async () => { requestCalls += 1; return response(); },
  });
  assert.equal(result.body, "<html>cached page</html>");
  assert.deepEqual(result.resolvedAddresses, []);
  assert.equal(dnsCalls, 0);
  assert.equal(requestCalls, 0);
  assert.equal(cacheHits, 1);
});

test("stores a successful network response in the persistent cache", async () => {
  let saved: Record<string, unknown> | undefined;
  let networkFetches = 0;
  const now = new Date("2026-12-21T10:00:00.000Z");
  const store = {
    getFreshResponse: async () => null,
    putResponse: async (value: CachedPublicResponse) => { saved = value as unknown as Record<string, unknown>; },
  };
  const result = await fetchPublicHtml("https://developer.example.org/project", {
    researchStore: store,
    onNetworkFetch: () => { networkFetches += 1; },
    cacheTtlMs: 60_000,
    now: () => now,
    resolveHost: async () => publicV4,
    request: async () => response({
      headers: {
        "content-type": "text/html; charset=utf-8",
        etag: '"release-1"',
        "last-modified": "Sun, 20 Dec 2026 10:00:00 GMT",
      },
    }),
  });
  assert.equal(result.statusCode, 200);
  assert.equal(networkFetches, 1);
  assert.equal(saved?.url, "https://developer.example.org/project");
  assert.equal(saved?.statusCode, 200);
  assert.equal(saved?.etag, '"release-1"');
  assert.equal(saved?.fetchedAt, now.toISOString());
  assert.equal(saved?.expiresAt, "2026-12-21T10:01:00.000Z");
  assert.deepEqual(Buffer.from(saved?.body as Uint8Array), Buffer.from(result.bodyBytes));
});

test("does not cache when cache TTL is zero", async () => {
  let writes = 0;
  const store = {
    getFreshResponse: async () => null,
    putResponse: async () => { writes += 1; },
  };
  await fetchPublicHtml("https://developer.example.org/project", {
    researchStore: store,
    cacheTtlMs: 0,
    resolveHost: async () => publicV4,
    request: async () => response(),
  });
  assert.equal(writes, 0);
});


test("revalidates an expired cache entry with ETag and reuses the body on HTTP 304", async () => {
  const cached: CachedPublicResponse = {
    url: "https://developer.example.org/project",
    statusCode: 200,
    contentType: "text/html",
    body: Buffer.from("<html>unchanged project</html>"),
    etag: '"project-v1"',
    lastModified: "Sun, 20 Dec 2026 10:00:00 GMT",
    fetchedAt: "2026-12-20T10:00:00.000Z",
    expiresAt: "2026-12-20T11:00:00.000Z",
  };
  let requestHeaders: Record<string, string> | undefined;
  let dnsCalls = 0;
  let networkFetches = 0;
  let cacheHits = 0;
  let saved: CachedPublicResponse | undefined;
  const now = new Date("2026-12-21T10:00:00.000Z");
  const result = await fetchPublicHtml(cached.url, {
    researchStore: {
      getFreshResponse: async () => null,
      getCachedResponse: async () => cached,
      putResponse: async (value) => { saved = value; },
    },
    now: () => now,
    cacheTtlMs: 60_000,
    onNetworkFetch: () => { networkFetches += 1; },
    onCacheHit: () => { cacheHits += 1; },
    resolveHost: async () => { dnsCalls += 1; return publicV4; },
    request: async (_url, _addresses, options) => {
      requestHeaders = options.headers;
      return response({ statusCode: 304, headers: { etag: '"project-v1"' }, body: "" });
    },
  });
  assert.equal(dnsCalls, 1, "expired entries must pass current public DNS validation");
  assert.equal(networkFetches, 1);
  assert.equal(cacheHits, 1);
  assert.equal(requestHeaders?.["if-none-match"], '"project-v1"');
  assert.equal(requestHeaders?.["if-modified-since"], "Sun, 20 Dec 2026 10:00:00 GMT");
  assert.equal(result.statusCode, 200);
  assert.equal(result.body, "<html>unchanged project</html>");
  assert.equal(result.fromCache, true);
  assert.equal(saved?.fetchedAt, now.toISOString());
  assert.equal(saved?.expiresAt, "2026-12-21T10:01:00.000Z");
  assert.deepEqual(Buffer.from(saved?.body ?? []), Buffer.from(cached.body));
});

test("rejects HTTP 304 when no matching cached representation exists", async () => {
  await assert.rejects(() => fetchPublicHtml("https://developer.example.org/project", {
    resolveHost: async () => publicV4,
    request: async () => response({ statusCode: 304, body: "" }),
  }), /without a matching cached representation/i);
});


test("robots.txt disallow blocks the seed before network fetch or cached content is returned", async () => {
  const requested: string[] = [];
  await assert.rejects(() => fetchPublicHtml("https://developer.example.org/private/project", {
    respectRobotsTxt: true,
    robotsCache: new Map(),
    resolveHost: async () => publicV4,
    request: async url => {
      requested.push(url.pathname);
      return url.pathname === "/robots.txt"
        ? response({ headers: { "content-type": "text/plain" }, body: "User-agent: AvitoContentStudio\\nDisallow: /private" })
        : response();
    },
  }), /robots\.txt disallows/i);
  assert.deepEqual(requested, ["/robots.txt"]);
});

test("explicit robots.txt HTTP 404 permits the public page", async () => {
  const requested: string[] = [];
  const result = await fetchPublicHtml("https://developer.example.org/project", {
    respectRobotsTxt: true,
    robotsCache: new Map(),
    resolveHost: async () => publicV4,
    request: async url => {
      requested.push(url.pathname);
      return url.pathname === "/robots.txt"
        ? response({ statusCode: 404, headers: { "content-type": "text/plain" }, body: "" })
        : response();
    },
  });
  assert.equal(result.statusCode, 200);
  assert.deepEqual(requested, ["/robots.txt", "/project"]);
});

test("robots.txt unavailable other than 404 fails closed before page fetch", async () => {
  const requested: string[] = [];
  await assert.rejects(() => fetchPublicHtml("https://developer.example.org/project", {
    respectRobotsTxt: true,
    robotsCache: new Map(),
    resolveHost: async () => publicV4,
    request: async url => {
      requested.push(url.pathname);
      return url.pathname === "/robots.txt"
        ? response({ statusCode: 503, headers: { "content-type": "text/plain" }, body: "temporarily unavailable" })
        : response();
    },
  }), /could not be verified.*HTTP 503/i);
  assert.deepEqual(requested, ["/robots.txt"]);
});

test("checks robots policy for redirect targets before following them", async () => {
  const requested: string[] = [];
  await assert.rejects(() => fetchPublicHtml("https://developer.example.org/start", {
    respectRobotsTxt: true,
    robotsCache: new Map(),
    resolveHost: async () => publicV4,
    request: async url => {
      requested.push(url.pathname);
      if (url.pathname === "/robots.txt") {
        return response({ headers: { "content-type": "text/plain" }, body: "User-agent: AvitoContentStudio\\nDisallow: /blocked" });
      }
      if (url.pathname === "/start") return response({ statusCode: 302, headers: { location: "/blocked" }, body: "" });
      return response();
    },
  }), /robots\.txt disallows/i);
  assert.deepEqual(requested, ["/robots.txt", "/start"]);
});

test("reuses one robots policy response across pages in the same intake", async () => {
  let robotsRequests = 0;
  let pageRequests = 0;
  const robotsCache = new Map<string, { checkedAt: number; body: string | null }>();
  const options = {
    respectRobotsTxt: true,
    robotsCache,
    resolveHost: async () => publicV4,
    request: async (url: URL) => {
      if (url.pathname === "/robots.txt") {
        robotsRequests += 1;
        return response({ headers: { "content-type": "text/plain" }, body: "User-agent: *\\nAllow: /" });
      }
      pageRequests += 1;
      return response();
    },
  };
  await fetchPublicHtml("https://developer.example.org/project", options);
  await fetchPublicHtml("https://developer.example.org/about", options);
  assert.equal(robotsRequests, 1);
  assert.equal(pageRequests, 2);
});
