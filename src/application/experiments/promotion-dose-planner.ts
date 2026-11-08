import type { UUID } from "../../domain/model.js";
import { cohortKey, DEFAULT_COHORT_POLICY } from "../analytics/cohorts.js";
import type { DailyAgentDataset } from "../agent/daily-agent-data-provider.js";

export interface PromotionDoseCohort {
  scopeKey: string;
  listingIds: UUID[];
}

export interface PromotionDosePlanningPolicy {
  minimumListingsPerArm: number;
  incrementalSpendKopecks: number;
  measurementDays: number;
}

function isComparableProperty(property: DailyAgentDataset["properties"][number]): boolean {
  return typeof property.complex === "string" && property.complex.trim().length > 0 &&
    typeof property.propertyType === "string" && property.propertyType.trim().length > 0 &&
    Number.isSafeInteger(property.rooms) && property.rooms! >= 0 &&
    Number.isSafeInteger(property.priceKopecks) && property.priceKopecks! > 0 &&
    Number.isFinite(property.areaM2) && property.areaM2! > 0;
}

function comparableScopeKey(property: DailyAgentDataset["properties"][number]): string {
  const key = cohortKey(property, DEFAULT_COHORT_POLICY);
  // All dimensions required by sameComparableCohort are present before this key is built.
  return "COMPARABLE_PROPERTY:" + JSON.stringify([
    key.policyVersion,
    key.propertyType,
    key.complex,
    key.rooms,
    key.priceBand,
    key.areaBand,
  ]);
}

export function findPromotionDoseCohorts(
  dataset: DailyAgentDataset,
  policy: PromotionDosePlanningPolicy,
): PromotionDoseCohort[] {
  if (!Number.isSafeInteger(policy.minimumListingsPerArm) || policy.minimumListingsPerArm < 10) {
    throw new Error("minimumListingsPerArm must be at least 10");
  }
  if (!Number.isSafeInteger(policy.incrementalSpendKopecks) || policy.incrementalSpendKopecks <= 0) {
    throw new Error("incrementalSpendKopecks must be a positive safe integer");
  }
  if (!Number.isSafeInteger(policy.measurementDays) || policy.measurementDays < 3) {
    throw new Error("measurementDays must be at least 3");
  }

  const propertiesById = new Map(dataset.properties.map((property) => [property.id, property]));
  const byScope = new Map<string, Set<UUID>>();
  for (const item of dataset.items) {
    const property = propertiesById.get(item.listing.propertyId);
    if (!property || !isComparableProperty(property)) continue;
    const scopeKey = comparableScopeKey(property);
    const existing = byScope.get(scopeKey) ?? new Set<UUID>();
    existing.add(item.listing.id);
    byScope.set(scopeKey, existing);
  }

  return [...byScope.entries()]
    .map(([scopeKey, listingIds]) => ({ scopeKey, listingIds: [...listingIds].sort() }))
    .filter((cohort) => cohort.listingIds.length >= policy.minimumListingsPerArm * 4)
    .sort((a, b) => a.scopeKey.localeCompare(b.scopeKey));
}

export function doseTargets(incrementalSpendKopecks: number): {
  CONTROL: number;
  LOW: number;
  MEDIUM: number;
  HIGH: number;
} {
  if (!Number.isSafeInteger(incrementalSpendKopecks) || incrementalSpendKopecks <= 0) {
    throw new Error("incrementalSpendKopecks must be a positive safe integer");
  }
  return {
    CONTROL: 0,
    LOW: incrementalSpendKopecks,
    MEDIUM: incrementalSpendKopecks * 2,
    HIGH: incrementalSpendKopecks * 3,
  };
}
