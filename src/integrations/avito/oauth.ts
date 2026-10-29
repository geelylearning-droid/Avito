import type { AvitoConfig } from "./config.js";
import { AvitoIntegrationError } from "./types.js";

interface TokenResponse {
  access_token: string;
  expires_in?: number;
}

function isTokenResponse(value: unknown): value is TokenResponse {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.access_token === "string" &&
    record.access_token.length > 0
  );
}

export class AvitoOAuthClient {
  private cached?: { token: string; expiresAt: number };

  constructor(
    private readonly config: AvitoConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  invalidate(): void {
    this.cached = undefined;
  }

  async accessToken(forceRefresh = false): Promise<string> {
    const now = Date.now();
    if (
      !forceRefresh &&
      this.cached &&
      this.cached.expiresAt - 30_000 > now
    ) {
      return this.cached.token;
    }

    const body = new URLSearchParams({
      grant_type: "client_credentials",
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
    });

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.config.baseUrl}/token`, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
        },
        body,
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
    } catch {
      throw new AvitoIntegrationError(
        "Avito OAuth network request failed",
        "AUTH",
      );
    }

    if (!response.ok) {
      throw new AvitoIntegrationError(
        `Avito OAuth failed with HTTP ${response.status}`,
        "AUTH",
        response.status,
      );
    }

    const json: unknown = await response.json();
    if (!isTokenResponse(json)) {
      throw new AvitoIntegrationError(
        "Unexpected Avito OAuth response shape",
        "CONTRACT",
      );
    }

    const ttl =
      typeof json.expires_in === "number" && json.expires_in > 0
        ? json.expires_in
        : 3600;

    this.cached = {
      token: json.access_token,
      expiresAt: now + ttl * 1000,
    };

    return json.access_token;
  }
}
