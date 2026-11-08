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
  autoloadCurrent: {
    capability: "autoload_current", operationId: "getCurrentUpload",
    evidence: "CONFIRMED_EXACT", method: "GET", path: "/autoload/v4/uploads/current",
    mutation: false, financial: false, executable: true,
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
