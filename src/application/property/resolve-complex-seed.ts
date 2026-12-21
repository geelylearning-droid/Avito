import type { PageFieldCandidate, StructuredPageExtraction } from "../../integrations/property-collector/structured-page-extractor.js";

export interface ResolvedComplexSeedIdentity {
  name: string;
  city: string;
  canonicalUrl: string;
  developer?: string;
  identityBasis?: "STRUCTURED_DATA" | "CONSISTENT_PAGE_METADATA";
  confidence?: number;
}

export type ComplexSeedIdentityResult =
  | { status: "RESOLVED"; identity: ResolvedComplexSeedIdentity }
  | { status: "UNRESOLVED"; missing: Array<"COMPLEX_NAME" | "CITY">; reason: string };

function uniqueValues(candidates: readonly PageFieldCandidate[], fieldKey: string, locatorSuffix?: string): string[] {
  return [...new Set(candidates
    .filter((candidate) => candidate.subjectHint === "COMPLEX" && candidate.fieldKey === fieldKey &&
      (!locatorSuffix || candidate.locator.endsWith(locatorSuffix) ||
        candidate.strategy === "META" || candidate.strategy === "HTML_TITLE"))
    .map((candidate) => candidate.value.trim())
    .filter(Boolean))];
}

/**
 * Resolves identity only from structured data explicitly typed as a residential complex.
 * Page titles, hostnames, anchor text and untyped metadata are not identity proof.
 */
export function resolveComplexSeedIdentity(
  extraction: StructuredPageExtraction,
  finalUrl: string,
): ComplexSeedIdentityResult {
  const names = uniqueValues(extraction.candidates, "property.name", "/name");
  const cities = uniqueValues(extraction.candidates, "property.city", "/address.addressLocality");
  const developers = uniqueValues(extraction.candidates, "property.developer");

  if (names.length !== 1 || cities.length !== 1) {
    const missing: Array<"COMPLEX_NAME" | "CITY"> = [];
    if (names.length !== 1) missing.push("COMPLEX_NAME");
    if (cities.length !== 1) missing.push("CITY");
    return {
      status: "UNRESOLVED",
      missing,
      reason: names.length > 1 || cities.length > 1
        ? "На исходной странице обнаружены неоднозначные структурированные сведения о ЖК."
        : "На странице недостаточно однозначных структурированных данных о названии ЖК и городе.",
    };
  }

  const metadataIdentity = extraction.candidates.some((candidate) =>
    candidate.subjectHint === "COMPLEX" &&
    (candidate.strategy === "META" || candidate.strategy === "HTML_TITLE") &&
    (candidate.fieldKey === "property.name" || candidate.fieldKey === "property.city"));
  return {
    status: "RESOLVED",
    identity: {
      name: names[0]!,
      city: cities[0]!,
      canonicalUrl: extraction.canonicalUrl ?? finalUrl,
      identityBasis: metadataIdentity ? "CONSISTENT_PAGE_METADATA" : "STRUCTURED_DATA",
      confidence: metadataIdentity ? 0.62 : 0.9,
      ...(developers.length === 1 ? { developer: developers[0]! } : {}),
    },
  };
}

/**
 * A discovered page may be attached to COMPLEX only when it contains an explicit
 * COMPLEX-typed structured entity and no BUILDING/LOT entity. Unresolved markup
 * is not enough to assign scope.
 */
export function isClearlyComplexScopedPage(
  extraction: StructuredPageExtraction,
  expectedIdentity?: Pick<ResolvedComplexSeedIdentity, "name" | "city">,
): boolean {
  const hasComplex = extraction.candidates.some((candidate) => candidate.subjectHint === "COMPLEX");
  const hasNarrowerScope = extraction.candidates.some((candidate) =>
    candidate.subjectHint === "BUILDING" || candidate.subjectHint === "LOT");
  if (!hasComplex || hasNarrowerScope) return false;
  if (expectedIdentity === undefined) return true;
  const normalizedExpectedName = expectedIdentity.name.trim().toLocaleLowerCase("ru");
  const normalizedExpectedCity = expectedIdentity.city.trim().toLocaleLowerCase("ru");
  const scopedNames = uniqueValues(extraction.candidates, "property.name");
  const scopedCities = uniqueValues(extraction.candidates, "property.city", "/address.addressLocality");
  return scopedNames.length === 1 && scopedCities.length === 1 &&
    scopedNames[0]!.toLocaleLowerCase("ru") === normalizedExpectedName &&
    scopedCities[0]!.toLocaleLowerCase("ru") === normalizedExpectedCity;
}
