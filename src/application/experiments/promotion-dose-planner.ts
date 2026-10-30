import type { UUID } from "../../domain/model.js";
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

  const byScope = new Map<string, UUID[]>();
  for (const item of dataset.items) {
    const property = dataset.properties.find((candidate) => candidate.id === item.listing.propertyId);
    if (!property) continue;
    const scopeKey = `PROPERTY_TYPE:${property.propertyType}`;
    const existing = byScope.get(scopeKey) ?? [];
    existing.push(item.listing.id);
    byScope.set(scopeKey, existing);
  }

  return [...byScope.entries()]
    .map(([scopeKey, listingIds]) => ({
      scopeKey,
      listingIds: [...new Set(listingIds)].slice(0, policy.minimumListingsPerArm * 4),
    }))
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
