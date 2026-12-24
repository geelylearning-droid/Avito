export type OperationEvidence =
  | "CONFIRMED_EXACT"
  | "CONFIRMED_SCHEMA_AUDIT"
  | "NEEDS_SOURCE_IMPORT"
  | "HUMAN_OR_EXTERNAL";

export interface AvitoOperation {
  capability: string;
  operationId?: string;
  evidence: OperationEvidence;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path?: string;
  oauthScopes?: readonly string[];
  mutation: boolean;
  financial: boolean;
  executable: boolean;
}

export const AVITO_OPERATIONS = {
  /**
   * Messenger endpoint shapes are supported by the public API schema audit,
   * but real-estate category entitlement and company-account credentials have
   * not been verified. Keep every Messenger operation non-executable until
   * an authorized account acceptance confirms those prerequisites.
   */
  messengerChats: {
    capability: "messenger_chats", operationId: "getChatsV2",
    evidence: "CONFIRMED_SCHEMA_AUDIT", method: "GET", path: "/messenger/v2/accounts/{user_id}/chats",
    mutation: false, financial: false, executable: false,
  },
  messengerMessages: {
    capability: "messenger_messages", operationId: "getMessagesV3",
    evidence: "CONFIRMED_SCHEMA_AUDIT", method: "GET", path: "/messenger/v3/accounts/{user_id}/chats/{chat_id}/messages/",
    mutation: false, financial: false, executable: false,
  },
  messengerSendText: {
    capability: "messenger_send_text", operationId: "postSendMessage",
    evidence: "CONFIRMED_SCHEMA_AUDIT", method: "POST", path: "/messenger/v1/accounts/{user_id}/chats/{chat_id}/messages",
    mutation: true, financial: false, executable: false,
  },
  messengerWebhookSubscribe: {
    capability: "messenger_webhook_subscribe", operationId: "postWebhookV3",
    evidence: "CONFIRMED_SCHEMA_AUDIT", method: "POST", path: "/messenger/v3/webhook",
    mutation: true, financial: false, executable: false,
  },
  accountIdentity: {
    capability: "account_identity", operationId: "getUserInfoSelf",
    evidence: "CONFIRMED_EXACT", method: "GET", path: "/core/v1/accounts/self",
    mutation: false, financial: false, executable: true,
  },
  listItems: {
    capability: "list_items", operationId: "getItemsInfo",
    evidence: "CONFIRMED_EXACT", method: "GET", path: "/core/v1/items",
    oauthScopes: ["items:info"], mutation: false, financial: false, executable: true,
  },
  itemStatistics: {
    capability: "item_statistics", operationId: "itemAnalytics",
    evidence: "CONFIRMED_EXACT", method: "POST", path: "/stats/v2/accounts/{user_id}/items",
    oauthScopes: ["stats:read"], mutation: false, financial: false, executable: true,
  },
  spendings: {
    capability: "spendings", operationId: "accountSpendings",
    evidence: "CONFIRMED_EXACT", method: "POST", path: "/stats/v2/accounts/{user_id}/spendings",
    oauthScopes: ["stats:read"], mutation: false, financial: false, executable: true,
  },
  updatePrice: {
    capability: "update_price", operationId: "updatePrice",
    evidence: "CONFIRMED_EXACT", method: "POST", path: "/core/v1/items/{item_id}/update_price",
    mutation: true, financial: false, executable: false,
  },
  getVasPrices: {
    capability: "vas_prices", operationId: "vasPrices",
    evidence: "CONFIRMED_SCHEMA_AUDIT", method: "POST", path: "/core/v1/accounts/{userId}/vas/prices",
    mutation: false, financial: false, executable: true,
  },
  getCpxBids: {
    capability: "cpx_get_bids", operationId: "getBids",
    evidence: "CONFIRMED_EXACT", method: "GET", path: "/cpxpromo/1/getBids/{itemId}",
    oauthScopes: ["cpxpromo:read"], mutation: false, financial: false, executable: true,
  },
  getCpxPromotions: {
    capability: "cpx_get_promotions", operationId: "getPromotionsByItemIds",
    evidence: "CONFIRMED_EXACT", method: "POST", path: "/cpxpromo/1/getPromotionsByItemIds",
    oauthScopes: ["cpxpromo:read"], mutation: false, financial: false, executable: true,
  },
  cpxSetManual: {
    capability: "cpx_set_manual", operationId: "saveManualBid",
    evidence: "CONFIRMED_EXACT", method: "POST", path: "/cpxpromo/1/setManual",
    oauthScopes: ["cpxpromo:edit"], mutation: true, financial: true, executable: false,
  },
  cpxSetAuto: {
    capability: "cpx_set_auto", operationId: "saveAutoBid",
    evidence: "CONFIRMED_EXACT", method: "POST", path: "/cpxpromo/1/setAuto",
    oauthScopes: ["cpxpromo:edit"], mutation: true, financial: true, executable: false,
  },
  cpxRemove: {
    capability: "cpx_remove", operationId: "removePromotion",
    evidence: "CONFIRMED_EXACT", method: "POST", path: "/cpxpromo/1/remove",
    oauthScopes: ["cpxpromo:edit"], mutation: true, financial: true, executable: false,
  },
  autoloadUpload: {
    capability: "autoload_upload", operationId: "upload",
    evidence: "CONFIRMED_EXACT", method: "POST", path: "/autoload/v1/upload",
    mutation: true, financial: false, executable: false,
  },
  autoloadCategoryTree: {
    capability: "autoload_category_tree", operationId: "userDocsTree",
    evidence: "CONFIRMED_SCHEMA_AUDIT", method: "GET", path: "/autoload/v1/user-docs/tree",
    mutation: false, financial: false, executable: true,
  },
  autoloadCategoryFields: {
    capability: "autoload_category_fields", operationId: "userDocsNodeFields",
    evidence: "CONFIRMED_SCHEMA_AUDIT", method: "GET", path: "/autoload/v1/user-docs/node/{node_slug}/fields",
    mutation: false, financial: false, executable: true,
  },
  // v4 status reads remain fail-closed until authorized-account acceptance verifies entitlement.
  autoloadUploads: {
    capability: "autoload_uploads", operationId: "getUploads",
    evidence: "CONFIRMED_EXACT", method: "GET", path: "/autoload/v4/uploads",
    mutation: false, financial: false, executable: false,
  },
  autoloadCurrent: {
    capability: "autoload_current", operationId: "getCurrentUpload",
    evidence: "CONFIRMED_EXACT", method: "GET", path: "/autoload/v4/uploads/current",
    mutation: false, financial: false, executable: false,
  },
  autoloadCurrentItems: {
    capability: "autoload_current_items", operationId: "getCurrentUploadItems",
    evidence: "CONFIRMED_EXACT", method: "GET", path: "/autoload/v4/uploads/current/items",
    mutation: false, financial: false, executable: false,
  },
  autoloadLastSuccessful: {
    capability: "autoload_last_successful", operationId: "getLastSuccessfulUpload",
    evidence: "CONFIRMED_EXACT", method: "GET", path: "/autoload/v4/uploads/last_successful",
    mutation: false, financial: false, executable: false,
  },
  autoloadLastSuccessfulItems: {
    capability: "autoload_last_successful_items", operationId: "getLastSuccessfulUploadItems",
    evidence: "CONFIRMED_EXACT", method: "GET", path: "/autoload/v4/uploads/last_successful/items",
    mutation: false, financial: false, executable: false,
  },
} as const satisfies Record<string, AvitoOperation>;

export function requireExecutableOperation(operation: AvitoOperation): void {
  if (!operation.executable || !operation.method || !operation.path) {
    throw new Error(`Avito operation is not executable: ${operation.capability}`);
  }
}

export function requireMutationApproval(operation: AvitoOperation): void {
  if (operation.mutation && operation.executable) {
    throw new Error("Mutation adapters must pass Execution Safety Layer; registry presence is not approval");
  }
}
