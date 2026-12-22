import type { AvitoVasPrices, AvitoVasPriceItem } from "./read-only-api.js";
import type { AvitoMcpReadClient } from "./mcp-read-client.js";
import { AvitoIntegrationError } from "./types.js";

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

/** Normalizes the MCP VAS read response to the existing Avito application contract. */
export class AvitoMcpVasPriceSource {
  constructor(
    private readonly avito: Pick<AvitoMcpReadClient, "accountProfile" | "vasPrices">,
  ) {}

  async vasPrices(itemIds: number[]): Promise<AvitoVasPrices> {
    if (itemIds.length < 1 || itemIds.length > 100 ||
        itemIds.some((id) => !Number.isSafeInteger(id) || id <= 0) ||
        new Set(itemIds).size !== itemIds.length) {
      throw new AvitoIntegrationError("VAS itemIds must contain 1..100 unique positive safe integers", "CONTRACT");
    }

    const identity = record(await this.avito.accountProfile());
    if (!identity || !Number.isSafeInteger(identity.id) || (identity.id as number) <= 0) {
      throw new AvitoIntegrationError("Invalid Avito account identity for VAS price lookup", "CONTRACT");
    }
    const accountId = identity.id as number;
    const raw = await this.avito.vasPrices(itemIds, accountId);
    if (!Array.isArray(raw)) {
      throw new AvitoIntegrationError("Invalid VAS prices response: expected an array", "CONTRACT");
    }

    const requested = new Set(itemIds);
    const seen = new Set<number>();
    const money = (value: unknown, field: string): number => {
      if (!Number.isSafeInteger(value) || (value as number) < 0) {
        throw new AvitoIntegrationError("Invalid VAS " + field, "CONTRACT");
      }
      return value as number;
    };
    const items: AvitoVasPriceItem[] = raw.map((entry): AvitoVasPriceItem => {
      const row = record(entry);
      if (!row) throw new AvitoIntegrationError("Invalid VAS item response", "CONTRACT");
      const itemId = row.itemId;
      if (!Number.isSafeInteger(itemId) || (itemId as number) <= 0 ||
          !requested.has(itemId as number) || seen.has(itemId as number)) {
        throw new AvitoIntegrationError("Invalid, duplicate or unrequested VAS itemId", "CONTRACT");
      }
      seen.add(itemId as number);
      const vas = row.vas;
      const rawStickers = row.stickers ?? [];
      if (!Array.isArray(vas) || !Array.isArray(rawStickers)) {
        throw new AvitoIntegrationError("Invalid VAS services/stickers response", "CONTRACT");
      }
      const stickerRows: unknown[] = rawStickers;

      const serviceSlugs = new Set<string>();
      const services = vas.map((service): AvitoVasPriceItem["services"][number] => {
        const value = record(service);
        const slug = value?.slug;
        if (typeof slug !== "string" || !slug.trim() || slug.length > 100 || serviceSlugs.has(slug)) {
          throw new AvitoIntegrationError("Invalid or duplicate VAS slug", "CONTRACT");
        }
        serviceSlugs.add(slug);
        return {
          slug,
          priceRub: money(value?.price, "price"),
          priceOldRub: value?.priceOld === undefined || value.priceOld === null
            ? null
            : money(value.priceOld, "priceOld"),
        };
      });

      const stickers = stickerRows.map((sticker: unknown): AvitoVasPriceItem["stickers"][number] => {
        const value = record(sticker);
        if (!Number.isSafeInteger(value?.id) || (value?.id as number) <= 0 ||
            typeof value?.title !== "string" || typeof value.description !== "string") {
          throw new AvitoIntegrationError("Invalid VAS sticker", "CONTRACT");
        }
        return {
          id: value.id as number,
          title: value.title.slice(0, 200),
          description: value.description.slice(0, 500),
        };
      });
      return { itemId: itemId as number, services, stickers };
    });

    return { userId: accountId, items };
  }
}
