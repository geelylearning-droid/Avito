import type { PageFieldCandidate, StructuredPageExtraction } from "../../integrations/property-collector/structured-page-extractor.js";

export interface ResolvedComplexSeedIdentity {
  name: string;
  city: string;
  canonicalUrl: string;
  developer?: string;
}

export type ComplexSeedIdentityResult =
  | { status: "RESOLVED"; identity: ResolvedComplexSeedIdentity }
  | { status: "UNRESOLVED"; missing: Array<"COMPLEX_NAME" | "CITY">; reason: string };

function uniqueValues(candidates: readonly PageFieldCandidate[], fieldKey: string, locatorSuffix?: string): string[] {
  return [...new Set(candidates
    .filter((candidate) => candidate.subjectHint === "COMPLEX" && candidate.fieldKey === fieldKey &&
      (!locatorSuffix || candidate.locator.endsWith(locatorSuffix) ||
        candidate.strategy === "META" || candidate.strategy === "HTML_TITLE" || candidate.strategy === "VISIBLE_TEXT"))
    .map((candidate) => candidate.value.trim())
    .filter(Boolean))];
}

/**
 * Resolves identity from explicit complex-typed structured data or from a conservative
 * cross-check of page title, independent meta description and explicit city/address evidence.
 * Hostnames, URL slugs, anchor text and a title alone are never identity proof.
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

  return {
    status: "RESOLVED",
    identity: {
      name: names[0]!,
      city: cities[0]!,
      canonicalUrl: extraction.canonicalUrl ?? finalUrl,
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

function explicitProjectNameFromMetadata(value: string): string | undefined {
  const quoted = value.match(/(?:^|[\s([{])(?:ЖК|жилой\s+комплекс|клубный\s+дом|дом\s+на\s+набережной)\s*[«"“„]([^»"”]+)[»"”]/i);
  const unquoted = quoted ? undefined : value.match(/(?:^|[\s([{])(?:ЖК|жилой\s+комплекс)\s+([^,.;:()[\]–—-]+?)(?=\s+(?:на|в|по|от|рядом|расположен|расположена|расположено|находится|строится|строительство|предусмотрен|предусмотрены|включает|состоит|предлагает|предлагаются|квартиры|планировки)(?:\s|$)|[.,;]|$)/i);
  const newBuild = quoted || unquoted ? undefined : value.match(/новостройке\s+[«"“„]?([А-ЯЁA-Z][^,.;|]+?)(?=\s+(?:без\s+посредников|на\s+сайте|от\s+застройщика|в\s+Воронеже)|[|,.;]|$)/i);
  return (quoted?.[1] ?? unquoted?.[1] ?? newBuild?.[1])?.replace(/\s+/g, " ").trim();
}

function explicitCityFromMetadata(value: string): string | undefined {
  return value.match(/(?:^|[\s[(])(?:г\.\s*)?([А-ЯЁ][а-яё-]+(?:\s+[А-ЯЁ][а-яё-]+){0,2})\s*,/i)?.[1]?.trim();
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
  const pagePath = new URL(pathContext.pageUrl).pathname.toLocaleLowerCase("ru");
  const pageText = [
    extraction.pageTitle ?? "",
    ...extraction.candidates
      .filter((candidate) => candidate.fieldKey === "page.title" || candidate.fieldKey === "page.description")
      .map((candidate) => candidate.value),
    ...extraction.visibleTextBlocks.map((block) => block.text),
  ].join(" ").toLocaleLowerCase("ru");
  const isLotSelectionPage =
    /(?:^|\\/)(?:plan(?:-[^/]+)?|choice-flat|vibor-kv[^/]*|select-flat|apartments?)(?:\\/|$)/i.test(pagePath) ||
    /выбор\\s+квартир|планировк|(?:\\d+)[- ]?комнатн\\w*\\s+квартир|квартира\\s+\\d+[\\d.,]*\\s*м²|подбор\\s+квартир/i.test(pageText);
  if (isLotSelectionPage) return false;
  const isProjectSubpage = /ход\\s+строительства|о\\s+проекте|инфраструктур|расположени|генплан|документ|преимуществ|галере|фото/i.test(pageText);
  if (expectedIdentity) {
    const expectedName = expectedIdentity.name.replace(/^ЖК\s*/i, "").trim().toLocaleLowerCase("ru");
    const expectedCity = expectedIdentity.city.trim().toLocaleLowerCase("ru");
    const metadata = extraction.candidates
      .filter((candidate) => candidate.fieldKey === "page.title" || candidate.fieldKey === "page.description")
      .map((candidate) => candidate.value);
    const conflictingName = metadata.some((value) => {
      const name = explicitProjectNameFromMetadata(value);
      return name !== undefined && name.toLocaleLowerCase("ru") !== expectedName;
    });
    const conflictingCity = metadata.some((value) => {
      const city = explicitCityFromMetadata(value);
      return city !== undefined && city.toLocaleLowerCase("ru") !== expectedCity;
    });
    if (conflictingName || conflictingCity) return false;
  }
  const hasPageContext = extraction.visibleTextBlocks.length > 0 ||
    extraction.candidates.some((candidate) => candidate.fieldKey === "page.description") ||
    isProjectSubpage;
  return hasPageContext;
}
