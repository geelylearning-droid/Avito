import { AvitoIntegrationError } from "./types.js";

export interface AvitoConfig {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  timeoutMs: number;
  /**
   * Minimum spacing between Statistics API requests.
   *
   * The supplied Avito contract audit requires conservative throttling for
   * the relevant Stats operation. Keep the production default at 60 seconds
   * until the intended account's live limit is verified.
   */
  statsMinIntervalMs: number;
}

function required(name: string, value: string | undefined): string {
  const normalized = value?.trim();
  if (!normalized) {
    throw new AvitoIntegrationError(
      `Missing required environment variable: ${name}`,
      "CONFIG",
    );
  }
  return normalized;
}

export function loadAvitoConfig(
  env: Record<string, string | undefined> = process.env,
): AvitoConfig {
  const rawBaseUrl = env.AVITO_BASE_URL?.trim() || "https://api.avito.ru";
  let baseUrl: string;

  try {
    const parsed = new URL(rawBaseUrl);
    if (parsed.protocol !== "https:") throw new Error("HTTPS required");
    baseUrl = parsed.origin;
  } catch {
    throw new AvitoIntegrationError(
      "AVITO_BASE_URL must be a valid HTTPS origin",
      "CONFIG",
    );
  }

  const timeoutMs = Number(env.AVITO_TIMEOUT_MS ?? "10000");
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000) {
    throw new AvitoIntegrationError(
      "AVITO_TIMEOUT_MS must be an integer between 1000 and 60000",
      "CONFIG",
    );
  }

  const statsMinIntervalMs = Number(env.AVITO_STATS_MIN_INTERVAL_MS ?? "60000");
  if (
    !Number.isSafeInteger(statsMinIntervalMs) ||
    statsMinIntervalMs < 0 ||
    statsMinIntervalMs > 300000
  ) {
    throw new AvitoIntegrationError(
      "AVITO_STATS_MIN_INTERVAL_MS must be an integer between 0 and 300000",
      "CONFIG",
    );
  }

  return {
    baseUrl,
    clientId: required("AVITO_CLIENT_ID", env.AVITO_CLIENT_ID),
    clientSecret: required("AVITO_CLIENT_SECRET", env.AVITO_CLIENT_SECRET),
    timeoutMs,
    statsMinIntervalMs,
  };
}
