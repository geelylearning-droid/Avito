import type { ContentVersion } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";

export interface ContentValidationResult {
  status: "PASSED" | "REVIEW" | "BLOCKED";
  issues: string[];
}

export function validateContent(
  content: ContentVersion,
  facts: readonly VerifiedPropertyFact[],
  maxTitleLength?: number,
): ContentValidationResult {
  const issues: string[] = [];
  if (!content.title.trim()) issues.push("title_empty");
  if (maxTitleLength !== undefined && content.title.length > maxTitleLength) issues.push("title_too_long");
  if (/https?:\/\/|www\.|@|(?:\+?7|8)[\s(.-]*\d{3}[\s).-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}|whats?app|telegram|телеграм|вайбер|viber|позвон|телефон/i.test(content.description)) {
    issues.push("external_contact_or_url");
  }
  if (/\b(скидка|акция|выгодно)\b/i.test(content.title)) issues.push("unverified_promotional_title");
  const titleLetters = content.title.match(/[А-ЯЁA-Z]/gi) ?? [];
  const uppercaseTitleLetters = titleLetters.filter((letter) => letter === letter.toLocaleUpperCase("ru"));
  if (titleLetters.length >= 5 && uppercaseTitleLetters.length / titleLetters.length >= 0.8) issues.push("title_all_caps");
  if (/(?:^|[^а-яё])(продам|прода[её]тся|срочно|лучший|лучшая|лучшее|шикарн[а-яё]*|супер|идеальн[а-яё]*|эксклюзивн[а-яё]*|топ|недорого|выгодн[а-яё]*)(?:$|[^а-яё])/i.test(content.title)) issues.push("title_promotional_or_empty_language");
  if (/(?:https?:\/\/|www\.|@|\+?7[\s(.-]*\d{3}|8[\s(.-]*\d{3})/i.test(content.title)) issues.push("title_contact_or_url");
  if (/(?:₽|руб(?:лей|ля)?|\$|€)/i.test(content.title)) issues.push("title_price_should_use_price_field");
  const titleTokens = content.title.toLocaleLowerCase("ru").match(/[а-яёa-z0-9]+/gi) ?? [];
  if (titleTokens.length >= 5 && new Set(titleTokens).size / titleTokens.length < 0.75) issues.push("title_repeated_keywords");

  const trustedFacts = facts.filter((f) => f.provenance.source !== "ai" && (f.provenance.source !== "derived" || !!f.provenance.verifiedAt));
  const trustedKeys = new Set(trustedFacts.map((f) => f.key));
  const claims = content.claims ?? [];
  const claimedKeys = new Set(claims.map((claim) => claim.claim.split("=")[0] ?? ""));
  const body = `${content.title}\n${content.description}`.toLowerCase();
  const normalizedNumber = (value: string): string | null => {
    const match = value.replace(",", ".").match(/\d+(?:\.\d+)?/);
    return match?.[0] ?? null;
  };
  const factIsMentioned = (fact: VerifiedPropertyFact): boolean => {
    const value = String(fact.value).trim().toLowerCase();
    if (!value) return false;
    if (body.includes(value)) return true;
    // Treat punctuation and a coordinating "и" as equivalent separators in
    // natural-language enumerations, while preserving word order and content.
    const normalizeEvidenceText = (text: string): string => text
      .replace(/ё/g, "е")
      .replace(/(?<!\p{L})и(?!\p{L})/gu, " ")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .replace(/\s+/gu, " ")
      .trim();
    const normalizedValue = normalizeEvidenceText(value);
    if (normalizedValue && normalizeEvidenceText(body).includes(normalizedValue)) return true;
    const number = normalizedNumber(value);
    return !!number && body.replace(/,/g, ".").includes(number);
  };
  const semanticRequirements: Array<[string, string[], string[]]> = [
    ["rooms", ["rooms", "roomCount", "bedroomOneAreaM2", "bedroomTwoAreaM2"], ["комнат", "комн.", "спальн"]],
    ["areaM2", ["areaM2", "kitchenAreaM2", "bedroomAreaM2", "bedroomOneAreaM2", "bedroomTwoAreaM2", "kitchenLivingAreaM2"], ["м²", "кв. м", "площад"]],
    ["floor", ["floor"], ["этаж"]],
    ["complex", ["complex"], ["жилой комплекс", "жк "]],
    ["address", ["address"], ["адрес", "улиц", "проспект"]],
    ["transport", ["transport"], ["метро", "остановк", "транспорт"]],
    ["view", ["view"], ["вид из окна", "вид на "]],
    ["renovation", ["renovation", "finishMaterial", "finishComposition", "finishDetails"], ["ремонт", "отделк"]],
  ];
  for (const [key, factKeys, terms] of semanticRequirements) {
    if (factKeys.some((factKey) => trustedKeys.has(factKey) && claimedKeys.has(factKey))) continue;
    if (terms.some((term) => content.title.toLowerCase().includes(term) || content.description.toLowerCase().includes(term))) {
      issues.push(`ungrounded_semantic_claim:${key}`);
    }
  }

  const allowed = new Set(trustedFacts.map((f) => `${f.key}=${String(f.value).trim()}`));
  for (const claim of claims) {
    if (!allowed.has(claim.claim)) issues.push(`unsupported_claim:${claim.claim}`);
    if (claim.provenance.source === "ai") issues.push(`ai_as_fact_source:${claim.claim}`);
    const claimKey = claim.claim.split("=")[0] ?? "";
    const fact = trustedFacts.find(
      (candidate) => candidate.key === claimKey &&
        `${candidate.key}=${String(candidate.value).trim()}` === claim.claim,
    );
    if (fact && !factIsMentioned(fact)) issues.push(`claim_not_mentioned:${claim.claim}`);
  }

  return {
    status: issues.some((x) => x === "external_contact_or_url" || x.startsWith("unsupported_claim") || x.startsWith("ai_as_fact_source"))
      ? "BLOCKED"
      : issues.length > 0 ? "REVIEW" : "PASSED",
    issues,
  };
}
