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

const FACT_KEY_MAP: Record<string, string> = {
  "property.name": "property.name",
  "property.description": "property.description",
  "property.price": "lot.price",
  "property.currency": "lot.price_currency",
  "property.area": "lot.total_area",
  "property.rooms": "lot.room_count",
  "property.city": "complex.city",
  "property.street": "complex.street_address",
  "property.postal_code": "complex.postal_code",
  "property.image": "media.image_url",
  "property.developer": "complex.developer",
  "property.latitude": "complex.latitude",
  "property.longitude": "complex.longitude",
};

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
    factKey: FACT_KEY_MAP[candidate.fieldKey] ?? candidate.fieldKey,
    scope: context.scope,
    subjectId: context.subjectId,
    rawValue: candidate.value,
    normalizedValue: candidate.value,
    sourceId: context.sourceId,
    evidenceId: context.evidenceId,
    status: "CANDIDATE",
    extractionMethod: candidate.strategy === "JSON_LD" ? "STRUCTURED_DATA" : "FIELD_MAPPING",
    confidence: candidate.confidence,
    observedAt: context.observedAt,
  };
}
