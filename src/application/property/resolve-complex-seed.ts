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

export interface ComplexSeedPathContext {
  seedUrl: string;
  pageUrl: string;
}

/**
 * A non-root page under the exact user-supplied project path is a scope signal,
 * not proof of facts. It is safe only on the same origin and with a path boundary.
 */
export function isWithinComplexSeedPath(seedUrl: string, pageUrl: string): boolean {
  try {
    const seed = new URL(seedUrl);
    const page = new URL(pageUrl);
    if ((seed.protocol !== "http:" && seed.protocol !== "https:") ||
        (page.protocol !== "http:" && page.protocol !== "https:") ||
        seed.username || seed.password || page.username || page.password ||
        seed.origin !== page.origin) return false;
    const seedPath = seed.pathname.replace(/\/+$/, "") || "/";
    const pagePath = page.pathname.replace(/\/+$/, "") || "/";
    if (seedPath === "/") return false;
    return pagePath === seedPath || pagePath.startsWith(seedPath + "/");
  } catch {
    return false;
  }
}

/**
 * A discovered page may be attached to COMPLEX only when structured identity matches,
 * or when it is a content-bearing child of the exact user-supplied project path.
 * Building/lot subjects and contradictory identity evidence always quarantine the page.
 */
export function isClearlyComplexScopedPage(
  extraction: StructuredPageExtraction,
  expectedIdentity?: Pick<ResolvedComplexSeedIdentity, "name" | "city">,
  pathContext?: ComplexSeedPathContext,
): boolean {
  const hasNarrowerScope = extraction.candidates.some((candidate) =>
    candidate.subjectHint === "BUILDING" || candidate.subjectHint === "LOT");
  if (hasNarrowerScope) return false;

  const complexNames = uniqueValues(extraction.candidates, "property.name");
  const complexCities = uniqueValues(extraction.candidates, "property.city", "/address.addressLocality");
  const hasComplex = extraction.candidates.some((candidate) => candidate.subjectHint === "COMPLEX");

  if (expectedIdentity) {
    const expectedName = expectedIdentity.name.trim().toLocaleLowerCase("ru");
    const expectedCity = expectedIdentity.city.trim().toLocaleLowerCase("ru");
    if (complexNames.some((name) => name.toLocaleLowerCase("ru") !== expectedName) ||
        complexCities.some((city) => city.toLocaleLowerCase("ru") !== expectedCity)) return false;
    if (hasComplex && complexNames.length === 1 && complexCities.length === 1) return true;
  } else if (hasComplex) {
    return true;
  }

  if (!pathContext || !isWithinComplexSeedPath(pathContext.seedUrl, pathContext.pageUrl)) return false;
  const hasPageContext = extraction.visibleTextBlocks.length > 0 ||
    extraction.candidates.some((candidate) => candidate.fieldKey === "page.description");
  return hasPageContext;
}
