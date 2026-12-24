import type { HostRateLimiter, HostRateLimitLease } from "./host-rate-limiter.js";
import type { PostgresPropertyResearchStore } from "../../infrastructure/db/postgres-property-research-store.js";
import { lookup as dnsLookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import type { LookupFunction } from "node:net";
import { evaluateRobotsPolicy } from "./robots-policy.js";

export interface ResolvedPublicAddress {
  address: string;
  family: 4 | 6;
}

export interface SafeHtmlFetchResponse {
  finalUrl: string;
  statusCode: number;
  contentType: string;
  body: string;
  bodyBytes: Uint8Array;
  resolvedAddresses: string[];
  fromCache?: boolean;
}

export interface SafeHtmlFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  hostLimiter?: HostRateLimiter;
  allowedOrigins?: readonly string[];
  resolveHost?: (hostname: string) => Promise<ResolvedPublicAddress[]>;
  request?: (
    url: URL,
    addresses: readonly ResolvedPublicAddress[],
    options: { timeoutMs: number; maxBytes: number; headers?: Record<string, string> },
  ) => Promise<RawHttpResponse>;
  acceptedContentTypes?: readonly string[];
  researchStore?: {
    getFreshResponse: PostgresPropertyResearchStore["getFreshResponse"];
    getCachedResponse?: PostgresPropertyResearchStore["getCachedResponse"];
    putResponse: PostgresPropertyResearchStore["putResponse"];
  };
  cacheTtlMs?: number;
  now?: () => Date;
  onCacheHit?: () => void | Promise<void>;
  onNetworkFetch?: () => void | Promise<void>;
  /** Enforce robots.txt before cache reads and every network request. */
  respectRobotsTxt?: boolean;
  /** Share policy responses across the seed and discovered pages in one intake. */
  robotsCache?: Map<string, { checkedAt: number; body: string | null }>;
  robotsCacheTtlMs?: number;
  robotsUserAgent?: string;
}

export interface RawHttpResponse {
  statusCode: number;
  headers: Record<string, string | undefined>;
  body: string | Uint8Array;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_REDIRECTS = 4;
const REDIRECT_CODES = new Set([301, 302, 303, 307, 308]);

function ipv4IsPrivateOrReserved(address: string): boolean {
  const octets = address.split(".").map(Number);
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b, c] = octets as [number, number, number, number];
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113);
}

export function isPublicIpAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !ipv4IsPrivateOrReserved(address);
  if (family !== 6) return false;

  const normalized = address.toLowerCase();
  if (normalized === "::" || normalized === "::1" ||
      normalized.startsWith("fc") || normalized.startsWith("fd") ||
      /^fe[89ab]/.test(normalized) || normalized.startsWith("ff") ||
      normalized.startsWith("2001:db8") || normalized.startsWith("2001:0:") ||
      normalized.startsWith("2002:") || normalized.startsWith("::ffff:")) {
    return false;
  }
  return true;
}

function normalizedHostname(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
}

export function validatePublicHttpUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error("URL is malformed.");
  }

  if ((url.protocol !== "http:" && url.protocol !== "https:") ||
      url.username.length > 0 || url.password.length > 0 ||
      !url.hostname) {
    throw new Error("Only credential-free public HTTP(S) URLs are allowed.");
  }

  const hostname = normalizedHostname(url);
  if (hostname === "localhost" ||
      [".localhost", ".local", ".internal", ".test", ".invalid", ".example", ".onion", ".home.arpa"]
        .some((suffix) => hostname.endsWith(suffix))) {
    throw new Error("Local, reserved and non-public hostnames are not allowed.");
  }

  const family = isIP(hostname);
  if (family && !isPublicIpAddress(hostname)) {
    throw new Error("Private or reserved IP addresses are not allowed.");
  }

  url.hash = "";
  return url;
}

export async function resolvePublicHost(hostname: string): Promise<ResolvedPublicAddress[]> {
  const family = isIP(hostname);
  const addresses = family
    ? [{ address: hostname, family }]
    : await dnsLookup(hostname, { all: true, verbatim: true });

  if (addresses.length === 0 ||
      addresses.some((item) => !isPublicIpAddress(item.address))) {
    throw new Error("Host resolves to a private, reserved or unsupported network address.");
  }

  return addresses.map((item) => ({
    address: item.address,
    family: item.family as 4 | 6,
  }));
}

function requestPinned(
  url: URL,
  addresses: readonly ResolvedPublicAddress[],
  options: { timeoutMs: number; maxBytes: number; headers?: Record<string, string> },
): Promise<RawHttpResponse> {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === "https:" ? httpsRequest : httpRequest;
    const pinnedLookup: LookupFunction = (_hostname, lookupOptions, callback) => {
      if (lookupOptions && typeof lookupOptions === "object" && "all" in lookupOptions && lookupOptions.all) {
        callback(null, addresses.map((item) => ({ address: item.address, family: item.family })));
        return;
      }
      const selected = addresses[0];
      if (!selected) {
        callback(Object.assign(new Error("No validated DNS address."), { code: "ENOTFOUND" }), "", 0);
        return;
      }
      callback(null, selected.address, selected.family);
    };

    const request = transport(url, {
      method: "GET",
      headers: {
        accept: "text/html,application/xhtml+xml,text/plain,application/octet-stream",
        "accept-encoding": "identity",
        "user-agent": "AvitoContentStudio/1.0 (+public-page-fetch)",
        ...(options.headers ?? {}),
      },
      lookup: pinnedLookup,
      ...(url.protocol === "https:" ? { servername: normalizedHostname(url) } : {}),
    });

    let settled = false;
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      request.destroy();
      reject(error);
    };

    request.setTimeout(options.timeoutMs, () => fail(new Error("Public page request timed out.")));
    request.on("error", (error) => {
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
    request.on("response", (response) => {
      const headers: Record<string, string | undefined> = {};
      for (const [key, value] of Object.entries(response.headers)) {
        headers[key.toLowerCase()] = Array.isArray(value) ? value.join(", ") : value;
      }

      if (REDIRECT_CODES.has(response.statusCode ?? 0)) {
        response.resume();
        settled = true;
        resolve({ statusCode: response.statusCode ?? 0, headers, body: "" });
        return;
      }

      const chunks: Buffer[] = [];
      let byteCount = 0;
      response.on("data", (chunk: Buffer | string) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        byteCount += buffer.byteLength;
        if (byteCount > options.maxBytes) {
          fail(new Error("Public page exceeds the configured response-size limit."));
          return;
        }
        chunks.push(buffer);
      });
      response.on("error", fail);
      response.on("end", () => {
        if (settled) return;
        settled = true;
        resolve({
          statusCode: response.statusCode ?? 0,
          headers,
          body: Buffer.concat(chunks),
        });
      });
    });
    request.end();
  });
}

/**
 * Checks a public URL against the origin's robots.txt. Only an explicit HTTP
 * 404 is treated as an absent policy; all other retrieval failures fail closed.
 * The optional cache is intended to be shared for one bounded intake.
 */
export async function assertRobotsTxtAllows(
  input: string,
  options: SafeHtmlFetchOptions = {},
): Promise<void> {
  const target = validatePublicHttpUrl(input);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const resolveHost = options.resolveHost ?? resolvePublicHost;
  const request = options.request ?? requestPinned;
  const now = options.now ?? (() => new Date());
  const robotsCache = options.robotsCache ?? new Map<string, { checkedAt: number; body: string | null }>();
  const cacheTtlMs = options.robotsCacheTtlMs ?? 5 * 60 * 1000;
  if (!Number.isSafeInteger(cacheTtlMs) || cacheTtlMs < 0) {
    throw new Error("robots.txt cache TTL must be a non-negative safe integer.");
  }

  const cached = robotsCache.get(target.origin);
  let body: string | null;
  if (cached && now().getTime() - cached.checkedAt <= cacheTtlMs) {
    body = cached.body;
  } else {
    try {
      const robots = await fetchPublicHtmlInternal(new URL("/robots.txt", target.origin).toString(), {
        timeoutMs: Math.min(timeoutMs, 8_000),
        maxBytes: 128 * 1024,
        maxRedirects: 2,
        hostLimiter: options.hostLimiter,
        allowedOrigins: [target.origin],
        resolveHost,
        request,
        acceptedContentTypes: ["text/plain", "text/html", "application/octet-stream"],
        researchStore: options.researchStore,
        cacheTtlMs,
      }, true);
      body = robots.body;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes("HTTP 404")) {
        throw new Error("robots.txt could not be verified; collection is blocked: " + message);
      }
      body = null;
    }
    robotsCache.set(target.origin, { checkedAt: now().getTime(), body });
  }

  if (body === null) return;
  const decision = evaluateRobotsPolicy(body, target, options.robotsUserAgent ?? "AvitoContentStudio");
  if (!decision.allowed) throw new Error("robots.txt disallows this resource; collection is blocked: " + decision.reason);
}

async function fetchPublicHtmlInternal(
  input: string,
  options: SafeHtmlFetchOptions = {},
  skipRobotsCheck = false,
): Promise<SafeHtmlFetchResponse> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const resolveHost = options.resolveHost ?? resolvePublicHost;
  const request = options.request ?? requestPinned;

  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 ||
      !Number.isSafeInteger(maxBytes) || maxBytes < 1 ||
      !Number.isSafeInteger(maxRedirects) || maxRedirects < 0) {
    throw new Error("Safe fetch limits must be positive safe integers.");
  }

  let currentUrl = validatePublicHttpUrl(input);
  const cacheTtlMs = options.cacheTtlMs ?? 6 * 60 * 60 * 1000;
  const now = options.now ?? (() => new Date());
  if (!Number.isSafeInteger(cacheTtlMs) || cacheTtlMs < 0) throw new Error("Cache TTL must be a non-negative safe integer.");
  const allowedOrigins = options.allowedOrigins?.map((origin) => validatePublicHttpUrl(origin).origin);
  if (allowedOrigins && !allowedOrigins.includes(currentUrl.origin)) {
    throw new Error("Requested URL is outside the configured allowed origins.");
  }

  if (options.respectRobotsTxt && !skipRobotsCheck) {
    await assertRobotsTxtAllows(currentUrl.toString(), options);
  }
  let staleCached: Awaited<ReturnType<PostgresPropertyResearchStore["getFreshResponse"]>> = null;
  if (options.researchStore) {
    const cached = await options.researchStore.getFreshResponse(currentUrl.toString());
    const accepted = options.acceptedContentTypes ?? ["text/html", "application/xhtml+xml"];
    const usable = cached && cached.statusCode === 200 &&
      accepted.includes(cached.contentType.toLowerCase()) && cached.body.byteLength <= maxBytes;
    if (usable) {
      const bodyBytes = Buffer.from(cached.body);
      await options.onCacheHit?.();
      return {
        finalUrl: cached.url,
        statusCode: cached.statusCode,
        contentType: cached.contentType,
        body: bodyBytes.toString("utf8"),
        bodyBytes,
        resolvedAddresses: [],
        fromCache: true,
      };
    }
    if (options.researchStore.getCachedResponse) {
      const candidate = await options.researchStore.getCachedResponse(currentUrl.toString());
      if (candidate && candidate.statusCode === 200 &&
          accepted.includes(candidate.contentType.toLowerCase()) &&
          candidate.body.byteLength <= maxBytes) staleCached = candidate;
    }
  }
  const leases = new Map<string, HostRateLimitLease>();
  try {
    for (let redirectCount = 0; ; redirectCount += 1) {
      const hostname = normalizedHostname(currentUrl);
      if (options.hostLimiter && !leases.has(hostname)) {
        leases.set(hostname, await options.hostLimiter.acquireAsync(hostname));
      }

      const addresses = await resolveHost(hostname);
      if (addresses.length === 0 || addresses.some((item) => !isPublicIpAddress(item.address))) {
        throw new Error("DNS resolution did not produce only public addresses.");
      }

      await options.onNetworkFetch?.();
      const conditionalHeaders: Record<string, string> = {};
      if (staleCached && staleCached.url === currentUrl.toString()) {
        if (staleCached.etag) conditionalHeaders["if-none-match"] = staleCached.etag;
        if (staleCached.lastModified) conditionalHeaders["if-modified-since"] = staleCached.lastModified;
      }
      const response = await request(currentUrl, addresses, {
        timeoutMs,
        maxBytes,
        ...(Object.keys(conditionalHeaders).length ? { headers: conditionalHeaders } : {}),
      });
      if (response.statusCode === 304) {
        if (!staleCached || staleCached.url !== currentUrl.toString()) {
          throw new Error("Public page returned HTTP 304 without a matching cached representation.");
        }
        const bodyBytes = Buffer.from(staleCached.body);
        const fetchedAt = now();
        if (options.researchStore && cacheTtlMs > 0) {
          await options.researchStore.putResponse({
            ...staleCached,
            body: bodyBytes,
            ...(response.headers.etag ? { etag: response.headers.etag } : {}),
            ...(response.headers["last-modified"] ? { lastModified: response.headers["last-modified"] } : {}),
            fetchedAt: fetchedAt.toISOString(),
            expiresAt: new Date(fetchedAt.getTime() + cacheTtlMs).toISOString(),
          });
        }
        await options.onCacheHit?.();
        return {
          finalUrl: staleCached.url,
          statusCode: 200,
          contentType: staleCached.contentType,
          body: bodyBytes.toString("utf8"),
          bodyBytes,
          resolvedAddresses: addresses.map((item) => item.address),
          fromCache: true,
        };
      }
      if (REDIRECT_CODES.has(response.statusCode)) {
        if (redirectCount >= maxRedirects) throw new Error("Public page exceeded the redirect limit.");
        const location = response.headers.location;
        if (!location) throw new Error("Redirect response did not include a Location header.");
        const nextUrl = validatePublicHttpUrl(new URL(location, currentUrl).toString());
        if (allowedOrigins && !allowedOrigins.includes(nextUrl.origin)) {
          throw new Error("Redirect target is outside the configured allowed origins.");
        }
        if (options.respectRobotsTxt && !skipRobotsCheck) await assertRobotsTxtAllows(nextUrl.toString(), options);
        currentUrl = nextUrl;
        continue;
      }

      if (response.statusCode !== 200) {
        throw new Error(`Public page returned HTTP ${response.statusCode}.`);
      }

      const contentType = (response.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase();
      const acceptedContentTypes = options.acceptedContentTypes ?? ["text/html", "application/xhtml+xml"];
      if (!acceptedContentTypes.includes(contentType)) {
        throw new Error("The public resource returned a content type outside the configured allowlist; HTML content types are required by default.");
      }
      const contentEncoding = response.headers["content-encoding"]?.trim().toLowerCase();
      if (contentEncoding && contentEncoding !== "identity") {
        throw new Error("Compressed responses are not accepted by this bounded HTML adapter.");
      }

      const bodyBytes = typeof response.body === "string"
        ? Buffer.from(response.body, "utf8")
        : Buffer.from(response.body);
      const body = bodyBytes.toString("utf8");
      const byteLength = bodyBytes.byteLength;
      if (byteLength > maxBytes) throw new Error("Public page exceeds the configured response-size limit.");

      const fetchedAt = now();
      if (options.researchStore && cacheTtlMs > 0) {
        await options.researchStore.putResponse({
          url: currentUrl.toString(),
          statusCode: response.statusCode,
          contentType,
          body: bodyBytes,
          ...(response.headers.etag ? { etag: response.headers.etag } : {}),
          ...(response.headers["last-modified"] ? { lastModified: response.headers["last-modified"] } : {}),
          fetchedAt: fetchedAt.toISOString(),
          expiresAt: new Date(fetchedAt.getTime() + cacheTtlMs).toISOString(),
        });
      }
      return {
        finalUrl: currentUrl.toString(),
        statusCode: response.statusCode,
        contentType,
        body,
        bodyBytes,
        resolvedAddresses: addresses.map((item) => item.address),
        fromCache: false,
      };
    }
  } finally {
    for (const lease of leases.values()) lease.release();
  }
}


export async function fetchPublicHtml(
  input: string,
  options: SafeHtmlFetchOptions = {},
): Promise<SafeHtmlFetchResponse> {
  return fetchPublicHtmlInternal(input, options);
}
