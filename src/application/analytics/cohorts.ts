import type { Property } from "../../domain/model.js";

export interface CohortKey {
  complex?: string;
  propertyType: string;
  rooms?: number;
  priceBand?: number;
  areaBand?: number;
}

export function cohortKey(property: Property): CohortKey {
  return {
    complex: property.complex,
    propertyType: property.propertyType,
    rooms: property.rooms,
    priceBand:
      property.priceKopecks === undefined
        ? undefined
        : Math.floor(property.priceKopecks / 5_000_000),
    areaBand:
      property.areaM2 === undefined
        ? undefined
        : Math.floor(property.areaM2 / 10),
  };
}

export function sameComparableCohort(a: Property, b: Property): boolean {
  const left = cohortKey(a);
  const right = cohortKey(b);
  return (
    left.propertyType === right.propertyType &&
    left.complex === right.complex &&
    left.rooms === right.rooms &&
    left.priceBand === right.priceBand &&
    left.areaBand === right.areaBand
  );
}
