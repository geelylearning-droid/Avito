import { AvitoIntegrationError } from "./types.js";

export interface AvitoItemMetric {
  itemId: number;
  impressions?: number;
  views?: number;
  contacts?: number;
  allSpendingKopecks?: number;
  promoSpendingKopecks?: number;
  presenceSpendingKopecks?: number;
}

type Metric = { slug: string; value: number };

function isMetric(value: unknown): value is Metric {
  if (!value || typeof value !== "object") return false;
  const m = value as Record<string, unknown>;
  return typeof m.slug === "string" && typeof m.value === "number" && Number.isFinite(m.value);
}

export function normalizeItemStatsV2(raw: unknown): AvitoItemMetric[] {
  if (!raw || typeof raw !== "object") {
    throw new AvitoIntegrationError("Stats v2 response is not an object", "CONTRACT");
  }

  const result = (raw as Record<string, unknown>).result;
  if (!result || typeof result !== "object") {
    throw new AvitoIntegrationError("Stats v2 response has no result object", "CONTRACT");
  }

  const groupings = (result as Record<string, unknown>).groupings;
  if (!Array.isArray(groupings)) {
    throw new AvitoIntegrationError("Stats v2 result.groupings is not an array", "CONTRACT");
  }

  return groupings.map((group, index) => {
    if (!group || typeof group !== "object") {
      throw new AvitoIntegrationError(`Stats grouping ${index} is invalid`, "CONTRACT");
    }

    const g = group as Record<string, unknown>;
    const itemId = g.id ?? g.itemId;
    if (typeof itemId !== "number" || !Number.isSafeInteger(itemId) || itemId <= 0) {
      throw new AvitoIntegrationError(`Stats grouping ${index} has no valid item id`, "CONTRACT");
    }

    if (!Array.isArray(g.metrics) || !g.metrics.every(isMetric)) {
      throw new AvitoIntegrationError(`Stats grouping ${index} has invalid metrics`, "CONTRACT");
    }

    const bySlug = new Map(g.metrics.map((m) => [m.slug, m.value]));
    const out: AvitoItemMetric = { itemId };

    const setNonNegative = (
      slug: string,
      key: keyof Omit<AvitoItemMetric, "itemId">,
    ): void => {
      if (!bySlug.has(slug)) return;
      const value = bySlug.get(slug)!;
      if (value < 0) {
        throw new AvitoIntegrationError(`Stats metric ${slug} is negative`, "CONTRACT");
      }
      out[key] = value;
    };

    setNonNegative("impressions", "impressions");
    setNonNegative("views", "views");
    setNonNegative("contacts", "contacts");
    setNonNegative("allSpending", "allSpendingKopecks");
    setNonNegative("promoSpending", "promoSpendingKopecks");
    setNonNegative("presenceSpending", "presenceSpendingKopecks");

    return out;
  });
}
