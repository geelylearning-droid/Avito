import type { Property } from "../../domain/model.js";

export interface CohortPolicy {
  priceBandKopecks: number;
  areaBandM2: number;
  version: string;
}

export const DEFAULT_COHORT_POLICY: CohortPolicy = {
  priceBandKopecks: 100_000_000,
  areaBandM2: 10,
  version: "cohort-v2",
};

export interface CohortKey {
  complex?: string;
  propertyType: string;
  rooms?: number;
  priceBand?: number;
  areaBand?: number;
  policyVersion: string;
}

export function cohortKey(property: Property, policy = DEFAULT_COHORT_POLICY): CohortKey {
  return {
    complex: property.complex,
    propertyType: property.propertyType,
    rooms: property.rooms,
    priceBand: property.priceKopecks === undefined ? undefined : Math.floor(property.priceKopecks / policy.priceBandKopecks),
    areaBand: property.areaM2 === undefined ? undefined : Math.floor(property.areaM2 / policy.areaBandM2),
    policyVersion: policy.version,
  };
}

export function sameComparableCohort(a: Property, b: Property, policy = DEFAULT_COHORT_POLICY): boolean {
  const left = cohortKey(a, policy);
  const right = cohortKey(b, policy);
  if (left.complex === undefined || left.rooms === undefined || left.priceBand === undefined || left.areaBand === undefined) return false;
  if (right.complex === undefined || right.rooms === undefined || right.priceBand === undefined || right.areaBand === undefined) return false;
  return left.propertyType === right.propertyType &&
    left.complex === right.complex &&
    left.rooms === right.rooms &&
    left.priceBand === right.priceBand &&
    left.areaBand === right.areaBand;
}
