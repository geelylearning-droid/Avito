import type { AvitoConfig } from "./config.js";
import { AvitoOAuthClient } from "./oauth.js";
import { normalizeItemStatsV2, type AvitoItemMetric } from "./stats.js";
import { AvitoIntegrationError } from "./types.js";
import type { InventoryPage, InventorySource } from "../../application/ingestion/inventory-sync.js";

export class AvitoReadOnlyApi implements InventorySource {
  private readonly oauth: AvitoOAuthClient;
  constructor(private readonly config: AvitoConfig, private readonly fetchImpl: typeof fetch = fetch) {
    this.oauth = new AvitoOAuthClient(config, fetchImpl);
  }

  private async request(path: string, init: RequestInit, refreshed = false): Promise<unknown> {
    let attempt = 0;
    while (attempt < 3) {
      const token = await this.oauth.accessToken(refreshed);
      const response = await this.fetchImpl(this.config.baseUrl + path, {
        ...init,
        headers: { authorization: "Bearer " + token, accept: "application/json", ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });

      if (response.status === 401 && !refreshed) {
        this.oauth.invalidate();
        return this.request(path, init, true);
      }

      if (response.ok) return response.json();

      const retryable = response.status === 429 || response.status === 500 || response.status === 502 ||
        response.status === 503 || response.status === 504;
      if (!retryable || attempt === 2) {
        throw new AvitoIntegrationError("Avito read failed with HTTP " + response.status, "HTTP", response.status);
      }

      const retryAfter = Number(response.headers.get("retry-after") ?? "");
      const delayMs = Number.isFinite(retryAfter) && retryAfter >= 0
        ? Math.min(retryAfter * 1000, 2000)
        : [200, 500][attempt] ?? 500;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    }

    throw new AvitoIntegrationError("Avito read retry loop exhausted", "HTTP");
  }
  async readPage(page: number): Promise<InventoryPage> {
    const raw = await this.request("/core/v1/items?page=" + page + "&per_page=100", { method: "GET" }) as any;
    if (!raw || !Array.isArray(raw.resources) || !raw.meta) throw new AvitoIntegrationError("Invalid items response", "CONTRACT");
    const items = raw.resources.map((x: any) => {
      if (!Number.isSafeInteger(x?.id) || x.id <= 0) throw new AvitoIntegrationError("Invalid item id", "CONTRACT");
      return { externalItemId: String(x.id), status: typeof x.status === "string" ? x.status : undefined, raw: Object.freeze({ ...x }) };
    });
    if (!Number.isSafeInteger(raw.meta.pages) || raw.meta.pages < page) throw new AvitoIntegrationError("Invalid pagination metadata", "CONTRACT");
    return { items, page, isLastPage: page >= raw.meta.pages };
  }

  async itemStats(userId: number, itemIds: number[], dateFrom: string, dateTo: string): Promise<AvitoItemMetric[]> {
    if (!itemIds.length) return [];
    const requested = new Set(itemIds);
    const result: AvitoItemMetric[] = [];
    const seen = new Set<number>();
    const pageSize = 1000;

    for (let page = 0; page < 100; page += 1) {
      const offset = page * pageSize;
      const raw = await this.request("/stats/v2/accounts/" + userId + "/items", {
        method: "POST", headers: { "content-type": "application/json" },
        // The bundled official schema exposes categoryIDs/employeeIDs filters for itemAnalytics, not itemIDs.
        // Request item grouping and filter validated item-level rows locally.
        body: JSON.stringify({ dateFrom, dateTo, metrics:["impressions","views","contacts","allSpending","promoSpending","presenceSpending"], grouping:"item", limit:pageSize, offset }),
      });
      const pageMetrics = normalizeItemStatsV2(raw);
      for (const metric of pageMetrics) {
        if (requested.has(metric.itemId) && !seen.has(metric.itemId)) {
          seen.add(metric.itemId);
          result.push(metric);
        }
      }
      if (pageMetrics.length < pageSize) break;
      if (page === 99) throw new AvitoIntegrationError("Stats v2 pagination exceeded safety limit", "CONTRACT");
    }

    return result;
  }
  async cpxPromotions(itemIDs: number[]): Promise<unknown> {
    if (itemIDs.length < 1 || itemIDs.length > 200) throw new AvitoIntegrationError("CPX itemIDs must contain 1..200 items", "CONTRACT");
    return this.request("/cpxpromo/1/getPromotionsByItemIds", {
      method:"POST", headers:{ "content-type":"application/json" }, body:JSON.stringify({ itemIDs }),
    });
  }
}
