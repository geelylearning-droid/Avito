import type { ComplianceRule } from "./types.js";

export function ruleNeedsVerification(rule: ComplianceRule, now: string): boolean {
  if (rule.evidenceClass !== "A" && rule.scope === "AVITO") return true;
  if (!rule.verifiedAt) return true;
  if (!rule.staleAfter) return false;
  return Date.parse(now) >= Date.parse(rule.staleAfter);
}

export function publicationRuleUsable(rule: ComplianceRule, now: string): boolean {
  if (rule.scope !== "AVITO") return true;
  return rule.evidenceClass === "A" && !ruleNeedsVerification(rule, now);
}
