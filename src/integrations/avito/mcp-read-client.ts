import {
  AvitoMcpSidecar,
  type AvitoMcpCallResult,
} from "./mcp-sidecar.js";

function parseToolData(result: AvitoMcpCallResult, toolName: string): unknown {
  if (result.structuredContent !== undefined) return result.structuredContent;
  const textBlock = result.content.find((item) => item.type === "text" && typeof item.text === "string");
  if (!textBlock || typeof textBlock.text !== "string") {
    throw new Error(`Avito MCP tool returned no structured data: ${toolName}`);
  }
  const text = textBlock.text;
  const separator = text.indexOf("\n");
  const payload = separator >= 0 && /^status=\d{3}$/.test(text.slice(0, separator))
    ? text.slice(separator + 1)
    : text;
  if (!payload.trim() || payload.trim() === "(empty response body)") return null;
  try {
    return JSON.parse(payload);
  } catch {
    throw new Error(`Avito MCP tool returned a non-JSON payload: ${toolName}`);
  }
}

/**
 * Typed application-facing read facade over the pinned avito-mcp sidecar.
 * All operations are read-only and use the exact tool contracts from its domain modules.
 */
export class AvitoMcpReadClient {
  constructor(private readonly sidecar: AvitoMcpSidecar) {}

  private async read(
    name: Parameters<AvitoMcpSidecar["callReadTool"]>[0],
    args: Readonly<Record<string, unknown>> = {},
  ): Promise<unknown> {
    return parseToolData(await this.sidecar.callReadTool(name, args), name);
  }

  accountProfile(): Promise<unknown> {
    return this.read("user_get_user_info_self");
  }

  accountBalance(userId?: number): Promise<unknown> {
    return this.read("user_get_user_balance", userId === undefined ? {} : { user_id: userId });
  }

  listListings(input: {
    page?: number;
    perPage?: number;
    status?: string;
    category?: number;
    updatedAtFrom?: string;
  } = {}): Promise<unknown> {
    return this.read("items_get_items_info", {
      ...(input.page === undefined ? {} : { page: input.page }),
      ...(input.perPage === undefined ? {} : { per_page: input.perPage }),
      ...(input.status === undefined ? {} : { status: input.status }),
      ...(input.category === undefined ? {} : { category: input.category }),
      ...(input.updatedAtFrom === undefined ? {} : { updatedAtFrom: input.updatedAtFrom }),
    });
  }

  vasPrices(itemIds: readonly number[], userId?: number): Promise<unknown> {
    return this.read("items_post_vas_prices", {
      itemIds: [...itemIds],
      ...(userId === undefined ? {} : { userId }),
    });
  }

  listingDetails(itemId: number, userId?: number): Promise<unknown> {
    return this.read("items_get_item_info", {
      item_id: itemId,
      ...(userId === undefined ? {} : { user_id: userId }),
    });
  }

  listingAnalytics(input: {
    dateFrom: string;
    dateTo: string;
    metrics: readonly string[];
    grouping: "day" | "week" | "month" | "item" | "totals";
    limit: number;
    offset: number;
    userId?: number;
    filter?: Readonly<Record<string, unknown>>;
    sort?: { key: string; order: "asc" | "desc" };
  }): Promise<unknown> {
    return this.read("items_post_item_analytics", {
      dateFrom: input.dateFrom,
      dateTo: input.dateTo,
      metrics: [...input.metrics],
      grouping: input.grouping,
      limit: input.limit,
      offset: input.offset,
      ...(input.userId === undefined ? {} : { user_id: input.userId }),
      ...(input.filter === undefined ? {} : { filter: input.filter }),
      ...(input.sort === undefined ? {} : { sort: input.sort }),
    });
  }

  listChats(input: {
    itemIds?: readonly number[];
    limit?: number;
    offset?: number;
    unreadOnly?: boolean;
    chatTypes?: readonly ("u2i" | "u2u" | "a2u")[];
    userId?: number;
  } = {}): Promise<unknown> {
    return this.read("messenger_get_chats_v2", {
      ...(input.itemIds === undefined ? {} : { item_ids: [...input.itemIds] }),
      ...(input.limit === undefined ? {} : { limit: input.limit }),
      ...(input.offset === undefined ? {} : { offset: input.offset }),
      ...(input.unreadOnly === undefined ? {} : { unread_only: input.unreadOnly }),
      ...(input.chatTypes === undefined ? {} : { chat_types: [...input.chatTypes] }),
      ...(input.userId === undefined ? {} : { user_id: input.userId }),
    });
  }

  chatDetails(chatId: string, userId?: number): Promise<unknown> {
    return this.read("messenger_get_chat_by_id_v2", {
      chat_id: chatId,
      ...(userId === undefined ? {} : { user_id: userId }),
    });
  }

  chatMessages(input: {
    chatId: string;
    limit?: number;
    offset?: number;
    userId?: number;
  }): Promise<unknown> {
    return this.read("messenger_get_messages_v3", {
      chat_id: input.chatId,
      ...(input.limit === undefined ? {} : { limit: input.limit }),
      ...(input.offset === undefined ? {} : { offset: input.offset }),
      ...(input.userId === undefined ? {} : { user_id: input.userId }),
    });
  }

  autoloadCategoryTree(): Promise<unknown> {
    return this.read("autoload_user_docs_tree");
  }

  autoloadCategoryFields(nodeSlug: string): Promise<unknown> {
    return this.read("autoload_user_docs_node_fields", { node_slug: nodeSlug });
  }

  autoloadProfile(): Promise<unknown> {
    return this.read("autoload_get_profile_v2");
  }

  autoloadReports(input: {
    page?: number;
    perPage?: number;
    dateFrom?: string;
    dateTo?: string;
  } = {}): Promise<unknown> {
    return this.read("autoload_get_reports_v2", {
      ...(input.page === undefined ? {} : { page: input.page }),
      ...(input.perPage === undefined ? {} : { per_page: input.perPage }),
      ...(input.dateFrom === undefined ? {} : { date_from: input.dateFrom }),
      ...(input.dateTo === undefined ? {} : { date_to: input.dateTo }),
    });
  }

  autoloadReport(reportId: number): Promise<unknown> {
    return this.read("autoload_get_report_by_id_v3", { report_id: reportId });
  }

  autoloadLastCompletedReport(): Promise<unknown> {
    return this.read("autoload_get_last_completed_report_v3");
  }

  autoloadItemsInfo(ids: readonly string[]): Promise<unknown> {
    return this.read("autoload_get_autoload_items_info_v2", { query: ids.join(",") });
  }
  autoloadAdIdsByAvitoIds(avitoIds: readonly number[]): Promise<unknown> {
    return this.read("autoload_get_ad_ids_by_avito_ids", { query: avitoIds.join("|") });
  }

  autoloadAvitoIdsByAdIds(feedIds: readonly string[]): Promise<unknown> {
    return this.read("autoload_get_avito_ids_by_ad_ids", { query: feedIds.join("|") });
  }
}
