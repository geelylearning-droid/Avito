import type { AvitoStatsSource } from "../../application/ingestion/sync-avito-stats.js";
import {
  normalizeItemStatsV2,
  type AvitoItemMetric,
} from "./stats.js";
import type { AvitoMcpReadClient } from "./mcp-read-client.js";
import { AvitoIntegrationError } from "./types.js";

/**
 * Reuses the existing stats-sync port while delegating Avito transport,
 * OAuth, retry and rate-limit handling to the reference MCP implementation.
 */
export class AvitoMcpStatsSource implements AvitoStatsSource {
  constructor(private readonly avito: Pick<AvitoMcpReadClient, "listingAnalytics">) {}

  async itemStats(
    accountId: number,
    itemIds: number[],
    dateFrom: string,
    dateTo: string,
  ): Promise<AvitoItemMetric[]> {
    if (!Number.isSafeInteger(accountId) || accountId <= 0 ||
        itemIds.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
        new Set(itemIds).size !== itemIds.length) {
      throw new AvitoIntegrationError("Invalid account or listing identifiers for Avito MCP stats", "CONTRACT");
    }
    if (!itemIds.length) return [];

    const requested = new Set(itemIds);
    const seen = new Set<number>();
    const result: AvitoItemMetric[] = [];
    const pageSize = 1000;

    for (let page = 0; page < 100; page += 1) {
      const raw = await this.avito.listingAnalytics({
        dateFrom,
        dateTo,
        metrics: ["impressions", "views", "contacts", "allSpending", "promoSpending", "presenceSpending"],
        grouping: "item",
        limit: pageSize,
        offset: page * pageSize,
        userId: accountId,
      });
      const metrics = normalizeItemStatsV2(raw);
      for (const metric of metrics) {
        if (requested.has(metric.itemId) && !seen.has(metric.itemId)) {
          seen.add(metric.itemId);
          result.push(metric);
        }
      }
      if (metrics.length < pageSize) return result;
      if (page === 99) {
        throw new AvitoIntegrationError("Avito MCP stats pagination exceeded safety limit", "CONTRACT");
      }
    }
    return result;
  }
}
