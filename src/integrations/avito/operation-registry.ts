export type OperationEvidence =
  | "CONFIRMED_EXACT"
  | "CONFIRMED_SCHEMA_AUDIT"
  | "NEEDS_SOURCE_IMPORT"
  | "HUMAN_OR_EXTERNAL";

export interface AvitoOperation {
  capability: string;
  evidence: OperationEvidence;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path?: string;
  mutation: boolean;
  financial: boolean;
  executable: boolean;
}

export const AVITO_OPERATIONS = {
  accountIdentity: {
    capability: "account_identity",
    evidence: "CONFIRMED_EXACT",
    method: "GET",
    path: "/core/v1/accounts/self",
    mutation: false,
    financial: false,
    executable: true,
  },
  itemStatistics: {
    capability: "item_statistics",
    evidence: "CONFIRMED_SCHEMA_AUDIT",
    method: "POST",
    mutation: false,
    financial: false,
    executable: false,
  },
  spendings: {
    capability: "spendings",
    evidence: "CONFIRMED_SCHEMA_AUDIT",
    method: "POST",
    mutation: false,
    financial: false,
    executable: false,
  },
  paidPromotion: {
    capability: "paid_promotion",
    evidence: "CONFIRMED_SCHEMA_AUDIT",
    mutation: true,
    financial: true,
    executable: false,
  },
  publishOrEdit: {
    capability: "publish_or_edit_listing",
    evidence: "NEEDS_SOURCE_IMPORT",
    mutation: true,
    financial: false,
    executable: false,
  },
} as const satisfies Record<string, AvitoOperation>;

export function requireExecutableOperation(operation: AvitoOperation): void {
  if (!operation.executable || !operation.method || !operation.path) {
    throw new Error(`Avito operation is not executable: ${operation.capability}`);
  }
}
