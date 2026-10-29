import type { AvitoConfig } from "./config.js";
import { AvitoOAuthClient } from "./oauth.js";
import {
  AvitoIntegrationError,
  type AvitoAccountIdentity,
  type AvitoPort,
} from "./types.js";

function parseAccountIdentity(value: unknown): AvitoAccountIdentity {
  if (!value || typeof value !== "object") {
    throw new AvitoIntegrationError(
      "Unexpected account/self response shape",
      "CONTRACT",
    );
  }

  const raw = value as Record<string, unknown>;
  if (
    typeof raw.id !== "number" ||
    !Number.isSafeInteger(raw.id) ||
    raw.id <= 0
  ) {
    throw new AvitoIntegrationError(
      "account/self response has no valid numeric id",
      "CONTRACT",
    );
  }

  return { id: raw.id, raw: Object.freeze({ ...raw }) };
}

export class AvitoReadOnlyClient implements AvitoPort {
  private readonly oauth: AvitoOAuthClient;

  constructor(
    private readonly config: AvitoConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.oauth = new AvitoOAuthClient(config, fetchImpl);
  }

  async getAccountIdentity(): Promise<AvitoAccountIdentity> {
    return this.getAccountIdentityAttempt(false);
  }

  private async getAccountIdentityAttempt(
    refreshed: boolean,
  ): Promise<AvitoAccountIdentity> {
    const token = await this.oauth.accessToken(refreshed);

    let response: Response;
    try {
      response = await this.fetchImpl(
        `${this.config.baseUrl}/core/v1/accounts/self`,
        {
          method: "GET",
          headers: {
            authorization: `Bearer ${token}`,
            accept: "application/json",
          },
          signal: AbortSignal.timeout(this.config.timeoutMs),
        },
      );
    } catch {
      throw new AvitoIntegrationError(
        "Avito account network request failed",
        "HTTP",
      );
    }

    if (response.status === 401 && !refreshed) {
      this.oauth.invalidate();
      return this.getAccountIdentityAttempt(true);
    }

    if (!response.ok) {
      throw new AvitoIntegrationError(
        `Avito account request failed with HTTP ${response.status}`,
        "HTTP",
        response.status,
      );
    }

    return parseAccountIdentity(await response.json());
  }
}
