import type { PassportFactObservation, PassportScope } from "../../domain/property-passport.js";
import type { PageFieldCandidate } from "./structured-page-extractor.js";

export interface PassportCandidateContext {
  id: string;
  scope: PassportScope;
  subjectId: string;
  sourceId: string;
  evidenceId: string;
  observedAt: string;
}

const FACT_KEY_MAP: Record<string, Partial<Record<PassportScope, string>>> = {
  "property.name": {
    COMPLEX: "complex.name",
    BUILDING: "building.name",
    LOT: "lot.name",
  },
  "property.description": {
    COMPLEX: "complex.description",
    BUILDING: "building.description",
    LOT: "lot.description",
  },
  "property.price": { LOT: "lot.price" },
  "property.currency": { LOT: "lot.price_currency" },
  "property.area": { LOT: "lot.total_area" },
  "property.rooms": { LOT: "lot.room_count" },
  "property.city": {
    COMPLEX: "complex.city",
    BUILDING: "building.city",
    LOT: "lot.city",
  },
  "property.street": {
    COMPLEX: "complex.street_address",
    BUILDING: "building.street_address",
    LOT: "lot.street_address",
  },
  "property.postal_code": {
    COMPLEX: "complex.postal_code",
    BUILDING: "building.postal_code",
    LOT: "lot.postal_code",
  },
  "property.image": {
    COMPLEX: "media.image_url",
    BUILDING: "media.image_url",
    LOT: "media.image_url",
  },
  "property.developer": { COMPLEX: "complex.developer" },
  "property.floors_total": { BUILDING: "building.floors_total" },
  "property.commissioning": { BUILDING: "building.commissioning" },
  "property.handover": { BUILDING: "building.handover" },
  "property.latitude": {
    COMPLEX: "complex.latitude",
    BUILDING: "building.latitude",
    LOT: "lot.latitude",
  },
  "property.longitude": {
    COMPLEX: "complex.longitude",
    BUILDING: "building.longitude",
    LOT: "lot.longitude",
  },
};

export function mapPassportFactKey(fieldKey: string, scope: PassportScope): string {
  const scopedMapping = FACT_KEY_MAP[fieldKey];
  if (!scopedMapping) return fieldKey;
  const mapped = scopedMapping[scope];
  if (!mapped) {
    throw new Error(`Field "${fieldKey}" cannot be assigned to passport scope "${scope}".`);
  }
  return mapped;
}

/**
 * Converts one extraction result into an explicitly scoped passport candidate.
 * Scope and subject are supplied by the caller; page markup never decides them.
 * The resulting fact is always CANDIDATE and requires human/source review.
 */
export function toPassportFactCandidate(
  candidate: PageFieldCandidate,
  context: PassportCandidateContext,
): PassportFactObservation {
  return {
    id: context.id,
    factKey: mapPassportFactKey(candidate.fieldKey, context.scope),
    scope: context.scope,
    subjectId: context.subjectId,
    rawValue: candidate.value,
    normalizedValue: candidate.value,
    sourceId: context.sourceId,
    evidenceId: context.evidenceId,
    status: "CANDIDATE",
    extractionMethod: candidate.strategy === "JSON_LD" || candidate.strategy === "MICRODATA" ? "STRUCTURED_DATA" : "FIELD_MAPPING",
    confidence: candidate.confidence,
    observedAt: context.observedAt,
  };
}
