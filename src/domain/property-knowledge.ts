export const PROPERTY_FACT_SCOPES = [
  "unit",
  "building",
  "complex",
  "location",
  "transaction",
] as const;

export type PropertyFactScope = (typeof PROPERTY_FACT_SCOPES)[number];

export const PROPERTY_FACT_STATUSES = [
  "confirmed",
  "pending_review",
  "conflict",
  "rejected",
  "stale",
  "unknown",
] as const;

export type PropertyFactStatus = (typeof PROPERTY_FACT_STATUSES)[number];

export interface PropertyFactRecord {
  id: string;
  propertyId: string;
  scope: PropertyFactScope;
  fieldKey: string;
  value: unknown;
  normalizedValue: string;
  status: PropertyFactStatus;
  confidence?: number;
  validUntil?: string;
  verifiedAt?: string;
}

export interface PropertyFactAssessment {
  factId: string;
  status: PropertyFactStatus;
  reason:
    | "competing_values"
    | "expired"
    | "unchanged"
    | "not_a_candidate";
}

const CANDIDATE_STATUSES = new Set<PropertyFactStatus>([
  "confirmed",
  "pending_review",
  "conflict",
  "stale",
]);

/**
 * Reconciles facts for one property/scope/field.
 * This function can downgrade unsafe facts, but never promotes a fact to confirmed.
 */
export function assessPropertyFactGroup(
  facts: readonly PropertyFactRecord[],
  asOf: Date = new Date(),
): PropertyFactAssessment[] {
  if (facts.length === 0) return [];

  const propertyId = facts[0]?.propertyId;
  const scope = facts[0]?.scope;
  const fieldKey = facts[0]?.fieldKey;

  if (facts.some((fact) =>
    fact.propertyId !== propertyId ||
    fact.scope !== scope ||
    fact.fieldKey !== fieldKey
  )) {
    throw new Error("Fact group must contain one property, scope and field.");
  }

  const candidates = facts.filter((fact) => CANDIDATE_STATUSES.has(fact.status));
  const distinctValues = new Set(candidates.map((fact) => fact.normalizedValue));
  const hasConflict = distinctValues.size > 1;

  return facts.map((fact) => {
    if (!CANDIDATE_STATUSES.has(fact.status)) {
      return { factId: fact.id, status: fact.status, reason: "not_a_candidate" };
    }
    if (hasConflict) {
      return { factId: fact.id, status: "conflict", reason: "competing_values" };
    }
    if (
      fact.status === "confirmed" &&
      fact.validUntil !== undefined &&
      Date.parse(fact.validUntil) <= asOf.getTime()
    ) {
      return { factId: fact.id, status: "stale", reason: "expired" };
    }
    return { factId: fact.id, status: fact.status, reason: "unchanged" };
  });
}

export interface ClaimFactReference {
  status: PropertyFactStatus;
  evidenceCount: number;
  validUntil?: string;
}

/** A listing claim is allowed only when it maps to a confirmed, evidenced, fresh fact. */
export function isFactEligibleForListingClaim(
  fact: ClaimFactReference,
  asOf: Date = new Date(),
): boolean {
  if (fact.status !== "confirmed" || fact.evidenceCount < 1) return false;
  if (fact.validUntil === undefined) return true;
  const expiry = Date.parse(fact.validUntil);
  return Number.isFinite(expiry) && expiry > asOf.getTime();
}
