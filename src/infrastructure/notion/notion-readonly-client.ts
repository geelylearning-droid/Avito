/**
 * Minimal read-only Notion REST client.
 *
 * Security properties:
 * - fixed HTTPS origin (no caller-supplied URL);
 * - token is injected server-side and never included in errors;
 * - pinned Notion API version;
 * - bounded response bytes, timeout, retries and pagination;
 * - only GET and the read-only data-source query POST are exposed.
 */
export const NOTION_API_VERSION = "2026-12-01";
const NOTION_API_ORIGIN = "https://api.notion.com";
const DEFAULT_TIMEOUT_MS = 12_000;
const DEFAULT_MAX_RESPONSE_BYTES = 4 * 1024 * 1024;

export interface NotionApiClientOptions {
  token: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  maxResponseBytes?: number;
  maxRetries?: number;
}

export class NotionApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly retryable = false,
  ) {
    super(message);
    this.name = "NotionApiError";
  }
}

async function readBoundedBody(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let result = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new NotionApiError("Notion response exceeded configured size limit", 502, "response_too_large");
    }
    result += decoder.decode(value, { stream: true });
  }
  return result + decoder.decode();
}

function retryDelayMs(response: Response, attempt: number): number {
  const raw = response.headers.get("retry-after");
  if (raw) {
    const seconds = Number(raw);
    if (Number.isFinite(seconds)) return Math.min(5_000, Math.max(0, seconds * 1_000));
    const dateDelay = Date.parse(raw) - Date.now();
    if (Number.isFinite(dateDelay)) return Math.min(5_000, Math.max(0, dateDelay));
  }
  return Math.min(1_500, 250 * 2 ** attempt);
}

export class NotionReadOnlyClient {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly maxResponseBytes: number;
  private readonly maxRetries: number;

  constructor(private readonly options: NotionApiClientOptions) {
    if (!options.token.trim()) throw new Error("NOTION_API_TOKEN is required");
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
    this.maxRetries = Math.max(0, Math.min(3, options.maxRetries ?? 2));
  }

  async retrieveDataSource(dataSourceId: string): Promise<Record<string, unknown>> {
    return this.request("GET", `/v1/data_sources/${encodeURIComponent(dataSourceId)}`);
  }

  async queryDataSource(
    dataSourceId: string,
    body: { page_size: number; start_cursor?: string; filter_properties: string[] },
  ): Promise<Record<string, unknown>> {
    return this.request("POST", `/v1/data_sources/${encodeURIComponent(dataSourceId)}/query`, body);
  }

  private async request(
    method: "GET" | "POST",
    path: string,
    body?: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    for (let attempt = 0; ; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
      let response: Response;
      try {
        response = await this.fetchImpl(`${NOTION_API_ORIGIN}${path}`, {
          method,
          headers: {
            Authorization: `Bearer ${this.options.token}`,
            "Notion-Version": NOTION_API_VERSION,
            Accept: "application/json",
            ...(body ? { "Content-Type": "application/json" } : {}),
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
          signal: controller.signal,
          redirect: "error",
        });
      } catch (error) {
        if (attempt < this.maxRetries && !(error instanceof NotionApiError)) {
          await new Promise(resolve => setTimeout(resolve, Math.min(1_500, 250 * 2 ** attempt)));
          continue;
        }
        throw new NotionApiError(
          error instanceof Error && error.name === "AbortError" ? "Notion request timed out" : "Notion request failed",
          502,
          "transport_error",
          true,
        );
      } finally {
        clearTimeout(timeout);
      }

      if ((response.status === 429 || response.status >= 500) && attempt < this.maxRetries) {
        const delay = retryDelayMs(response, attempt);
        await response.body?.cancel();
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }

      const text = await readBoundedBody(response, this.maxResponseBytes);
      let parsed: unknown;
      try {
        parsed = text ? JSON.parse(text) : {};
      } catch {
        throw new NotionApiError("Notion returned invalid JSON", 502, "invalid_json");
      }
      if (!response.ok) {
        const payload = parsed as { code?: unknown; message?: unknown };
        throw new NotionApiError(
          typeof payload.message === "string" ? payload.message.slice(0, 300) : "Notion API request failed",
          response.status,
          typeof payload.code === "string" ? payload.code : undefined,
          response.status === 429 || response.status >= 500,
        );
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new NotionApiError("Notion returned an unexpected response shape", 502, "invalid_shape");
      }
      return parsed as Record<string, unknown>;
    }
  }
}
