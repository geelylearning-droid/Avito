import type { InventoryPage, InventorySource } from "../../application/ingestion/inventory-sync.js";
import { AvitoIntegrationError } from "./types.js";
import type { AvitoMcpReadClient } from "./mcp-read-client.js";

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

/**
 * Adapts the MCP listing inventory tool to the existing application port.
 * The application remains unaware of MCP tool names and raw protocol frames.
 */
export class AvitoMcpInventorySource implements InventorySource {
  constructor(private readonly avito: Pick<AvitoMcpReadClient, "listListings">) {}

  async readPage(page: number): Promise<InventoryPage> {
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new AvitoIntegrationError("Avito inventory page must be a positive safe integer", "CONTRACT");
    }

    const body = asRecord(await this.avito.listListings({ page, perPage: 100 }));
    const meta = asRecord(body?.meta);
    if (!body || !meta || !Array.isArray(body.resources) ||
        !Number.isSafeInteger(meta.pages) || (meta.pages as number) < page) {
      throw new AvitoIntegrationError("Invalid Avito MCP inventory page response", "CONTRACT");
    }

    const items = body.resources.map((value): InventoryPage["items"][number] => {
      const row = asRecord(value);
      if (!row || !Number.isSafeInteger(row.id) || (row.id as number) <= 0) {
        throw new AvitoIntegrationError("Invalid Avito MCP inventory item id", "CONTRACT");
      }
      return {
        externalItemId: String(row.id),
        ...(typeof row.status === "string" ? { status: row.status } : {}),
        raw: Object.freeze({ ...row }),
      };
    });

    return { items, page, isLastPage: page >= (meta.pages as number) };
  }
}
