import type { ContentVersion } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";

export interface ContentValidationResult {
  status: "PASSED" | "REVIEW" | "BLOCKED";
  issues: string[];
}

export function validateContent(
  content: ContentVersion,
  facts: readonly VerifiedPropertyFact[],
  maxTitleLength = 50,
): ContentValidationResult {
  const issues: string[] = [];
  if (!content.title.trim()) issues.push("title_empty");
  if (content.title.length > maxTitleLength) issues.push("title_too_long");
  if (/https?:\/\/|www\.|@/i.test(content.description)) issues.push("external_contact_or_url");
  if (/\b(скидка|акция|выгодно)\b/i.test(content.title)) issues.push("unverified_promotional_title");
  if (content.title === content.title.toUpperCase() && /[А-ЯA-Z]/.test(content.title)) issues.push("title_all_caps");

  const allowed = new Set(facts.filter((f) => f.provenance.source !== "ai").map((f) => `${f.key}=${String(f.value).trim()}`));
  for (const claim of content.claims) {
    if (!allowed.has(claim.claim)) issues.push(`unsupported_claim:${claim.claim}`);
    if (claim.provenance.source === "ai") issues.push(`ai_as_fact_source:${claim.claim}`);
  }

  return {
    status: issues.some((x) => x.startsWith("unsupported_claim") || x.startsWith("ai_as_fact_source"))
      ? "BLOCKED"
      : issues.length > 0 ? "REVIEW" : "PASSED",
    issues,
  };
}
