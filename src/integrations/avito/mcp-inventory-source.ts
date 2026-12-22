import type { InventoryPage, InventorySource } from "../../application/ingestion/inventory-sync.js";
import { AvitoIntegrationError } from "./types.js";
import type { AvitoMcpSidecar } from "./mcp-sidecar.js";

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
  constructor(private readonly sidecar: Pick<AvitoMcpSidecar, "callReadTool">) {}

  async readPage(page: number): Promise<InventoryPage> {
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new AvitoIntegrationError("Avito inventory page must be a positive safe integer", "CONTRACT");
    }

    const result = await this.sidecar.callReadTool("items_get_items_info", {
      page,
      per_page: 100,
    });
    const body = asRecord(result.structuredContent);
    const meta = asRecord(body?.meta);
    if (!body || !meta || !Array.isArray(body.resources) ||
        meta.page !== page || meta.per_page !== 100 || body.resources.length > 100) {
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

    return {
      items,
      page,
      // Avito's list response exposes page/per_page, not a total page count.
      // A short page is the only deterministic end marker in this contract.
      isLastPage: items.length < 100,
    };
  }
}
