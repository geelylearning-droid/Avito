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

const EXPERIMENTAL_LISTING_STATES = new Set(["ACTIVE", "PROMOTED"]);

function isComparableProperty(property: DailyAgentDataset["properties"][number]): boolean {
  return property.status === "AVAILABLE" && property.available !== false &&
    typeof property.complex === "string" && property.complex.trim().length > 0 &&
    typeof property.propertyType === "string" && property.propertyType.trim().length > 0 &&
    Number.isSafeInteger(property.rooms) && property.rooms! >= 0 &&
    Number.isSafeInteger(property.priceKopecks) && property.priceKopecks! > 0 &&
    Number.isFinite(property.areaM2) && property.areaM2! > 0;
}

export function promotionDoseScopeKey(property: DailyAgentDataset["properties"][number]): string {
  const key = cohortKey(property, DEFAULT_COHORT_POLICY);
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
  if (!Number.isSafeInteger(policy.minimumListingsPerArm) ||
      policy.minimumListingsPerArm < 10 ||
      policy.minimumListingsPerArm > Math.floor(Number.MAX_SAFE_INTEGER / 4)) {
    throw new Error("minimumListingsPerArm must be between 10 and the safe four-arm limit");
  }
  if (!Number.isSafeInteger(policy.incrementalSpendKopecks) || policy.incrementalSpendKopecks <= 0) {
    throw new Error("incrementalSpendKopecks must be a positive safe integer");
  }
  if (!Number.isSafeInteger(policy.measurementDays) || policy.measurementDays < 3) {
    throw new Error("measurementDays must be at least 3");
  }

  const propertiesById = new Map(dataset.properties.map((property) => [property.id, property]));
  // A property is the true independent asset. If it has multiple live Avito
  // listings, those listings can cannibalize one another and leak outcomes
  // across randomized arms, so exclude the whole property from this experiment.
  const listingIdsByProperty = new Map<UUID, Set<UUID>>();
  for (const item of dataset.items) {
    if (!EXPERIMENTAL_LISTING_STATES.has(item.listing.state)) continue;
    const property = propertiesById.get(item.listing.propertyId);
    if (!property || !isComparableProperty(property)) continue;
    const listingIds = listingIdsByProperty.get(property.id) ?? new Set<UUID>();
    listingIds.add(item.listing.id);
    listingIdsByProperty.set(property.id, listingIds);
  }

  const byScope = new Map<string, Set<UUID>>();
  for (const [propertyId, listingIds] of listingIdsByProperty) {
    if (listingIds.size !== 1) continue;
    const property = propertiesById.get(propertyId)!;
    const scopeKey = promotionDoseScopeKey(property);
    const existing = byScope.get(scopeKey) ?? new Set<UUID>();
    for (const listingId of listingIds) existing.add(listingId);
    byScope.set(scopeKey, existing);
  }

  const minimumCohortSize = policy.minimumListingsPerArm * 4;
  return [...byScope.entries()]
    .map(([scopeKey, listingIds]) => ({ scopeKey, listingIds: [...listingIds].sort() }))
    .filter((cohort) => cohort.listingIds.length >= minimumCohortSize)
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
  const targets = {
    CONTROL: 0,
    LOW: incrementalSpendKopecks,
    MEDIUM: incrementalSpendKopecks * 2,
    HIGH: incrementalSpendKopecks * 3,
  };
  if (![targets.LOW, targets.MEDIUM, targets.HIGH].every(Number.isSafeInteger)) {
    throw new Error("Dose target spend exceeds the safe integer range");
  }
  return targets;
}
