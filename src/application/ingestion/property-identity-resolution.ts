/**
 * Exact, namespaced property identity contract.
 *
 * This module deliberately has no persistence adapter. Phase one uses Notion as
 * the controlled operator register: the responsible employee confirms the exact
 * object-to-passport match. Source select fields and import row IDs are evidence,
 * never approval by themselves. This resolver is a pure contract/test seam; it
 * does not make the Notion review workflow live or prove agency ownership.
 */
export interface PropertyIdentityReference {
  /** Technical adapter/source key, e.g. a versioned Notion property data source. */
  sourceKey: string;
  /** Stable record ID inside that technical source (Notion page ID for Notion). */
  sourceRecordId: string;
  /** Business source namespace; IDs from different systems must never collide. */
  sourceNamespace: string;
  /** Stable business property key within sourceNamespace. */
  externalPropertyKey: string;
}

export interface ApprovedPropertyIdentityMapping extends PropertyIdentityReference {
  propertyId: string;
  passportId: string;
  status: "APPROVED" | "REVOKED" | "PENDING_REVIEW";
  approvedByUserId?: string;
  approvedAt?: string;
}

export type PropertyIdentityResolution =
  | { status: "RESOLVED"; propertyId: string; passportId: string }
  | { status: "UNRESOLVED"; reason: "REFERENCE_INCOMPLETE" | "NO_APPROVED_MAPPING" }
  | { status: "BLOCKED"; reason: "MAPPING_CONFLICT" | "MAPPING_NOT_APPROVED" | "MAPPING_AUDIT_INCOMPLETE" | "MAPPING_TARGET_INVALID" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function exactKey(reference: PropertyIdentityReference): string {
  return JSON.stringify([
    reference.sourceKey.trim(),
    reference.sourceRecordId.trim(),
    reference.sourceNamespace.trim(),
    reference.externalPropertyKey.trim(),
  ]);
}

function validReference(reference: unknown): reference is PropertyIdentityReference {
  if (typeof reference !== "object" || reference === null || Array.isArray(reference)) return false;
  const candidate = reference as Record<string, unknown>;
  return nonEmpty(candidate.sourceKey)
    && nonEmpty(candidate.sourceRecordId)
    && nonEmpty(candidate.sourceNamespace)
    && nonEmpty(candidate.externalPropertyKey);
}

/**
 * Resolves only one exact mapping candidate returned by an exact-key registry
 * lookup. No fuzzy matching, latest-wins, address/title matching, or inference
 * from a Notion review/select field. This pure function checks approval metadata
 * shape, not whether the approver was authorized; the persistence/approval layer
 * must enforce that. The caller must still revalidate property existence,
 * employee grants and the exact REVIEWED passport in the persistence transaction.
 */
export function resolveApprovedPropertyIdentity(
  reference: PropertyIdentityReference,
  mappings: readonly ApprovedPropertyIdentityMapping[],
): PropertyIdentityResolution {
  if (!validReference(reference)) return { status: "UNRESOLVED", reason: "REFERENCE_INCOMPLETE" };
  if (!Array.isArray(mappings) || mappings.some(mapping => !validReference(mapping))) {
    return { status: "BLOCKED", reason: "MAPPING_AUDIT_INCOMPLETE" };
  }
  const key = exactKey(reference);
  const candidates = mappings.filter(mapping => exactKey(mapping) === key);
  if (candidates.length === 0) return { status: "UNRESOLVED", reason: "NO_APPROVED_MAPPING" };
  if (candidates.length !== 1) return { status: "BLOCKED", reason: "MAPPING_CONFLICT" };

  const mapping = candidates[0]!;
  if (mapping.status !== "APPROVED") return { status: "BLOCKED", reason: "MAPPING_NOT_APPROVED" };
  if (!nonEmpty(mapping.approvedByUserId) || !UUID.test(mapping.approvedByUserId)
      || !nonEmpty(mapping.approvedAt) || !Number.isFinite(Date.parse(mapping.approvedAt))) {
    return { status: "BLOCKED", reason: "MAPPING_AUDIT_INCOMPLETE" };
  }
  if (!UUID.test(mapping.propertyId) || !UUID.test(mapping.passportId)) {
    return { status: "BLOCKED", reason: "MAPPING_TARGET_INVALID" };
  }
  return { status: "RESOLVED", propertyId: mapping.propertyId, passportId: mapping.passportId };
}
