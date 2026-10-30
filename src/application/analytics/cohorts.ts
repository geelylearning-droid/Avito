import type { Property } from "../../domain/model.js";

export interface CohortPolicy {
  version: string;
  priceBandKopecks: number;
  areaBandM2: number;
}

export const DEFAULT_COHORT_POLICY: CohortPolicy = {
  version: "cohort-v2-2026-10-29",
  priceBandKopecks: 100_000_000,
  areaBandM2: 10,
};

export interface CohortKey {
  complex?: string;
  district?: string;
  propertyType: string;
  rooms?: number;
  priceBand?: number;
  areaBand?: number;
  policyVersion: string;
}

export function cohortKey(property: Property, policy = DEFAULT_COHORT_POLICY): CohortKey {
  return {
    complex: property.complex,
    district: property.address?.district,
    propertyType: property.propertyType,
    rooms: property.rooms,
    priceBand: property.priceKopecks === undefined
      ? undefined
      : Math.floor(property.priceKopecks / policy.priceBandKopecks),
    areaBand: property.areaM2 === undefined
      ? undefined
      : Math.floor(property.areaM2 / policy.areaBandM2),
    policyVersion: policy.version,
  };
}

export function sameComparableCohort(
  a: Property,
  b: Property,
  policy = DEFAULT_COHORT_POLICY,
): boolean {
  const left = cohortKey(a, policy);
  const right = cohortKey(b, policy);
  return (
    left.propertyType === right.propertyType &&
    left.complex !== undefined &&
    right.complex !== undefined &&
    left.complex === right.complex &&
    left.rooms !== undefined &&
    right.rooms !== undefined &&
    left.rooms === right.rooms &&
    left.priceBand !== undefined &&
    right.priceBand !== undefined &&
    left.priceBand === right.priceBand &&
    left.areaBand !== undefined &&
    right.areaBand !== undefined &&
    left.areaBand === right.areaBand
  );
}
