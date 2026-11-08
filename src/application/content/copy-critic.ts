import type { ContentVersion } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import { validateContent } from "./content-validator.js";
import { analyzeDescriptionIntelligence, type DescriptionIntelligenceReport } from "./description-intelligence.js";

export interface CritiqueIssue {
  code: string;
  severity: "INFO" | "REVIEW" | "BLOCK";
  message: string;
}

export interface CritiqueResult {
  verdict: "PASS" | "REVIEW" | "BLOCK";
  issues: CritiqueIssue[];
  intelligence: DescriptionIntelligenceReport;
}

export function critiqueCopy(
  content: ContentVersion,
  facts: readonly VerifiedPropertyFact[],
  searchIntent?: string,
): CritiqueResult {
  const validation = validateContent(content, facts);
  const intelligence = analyzeDescriptionIntelligence({
    content,
    facts,
    ...(searchIntent ? { searchIntent } : {}),
  });
  const issues: CritiqueIssue[] = validation.issues.map((code) => ({
    code,
    severity: validation.status === "BLOCKED" ? "BLOCK" : "REVIEW",
    message: code,
  }));
  for (const issue of intelligence.quality.issues) {
    if (!issues.some((existing) => existing.code === issue.code)) {
      issues.push({ code: issue.code, severity: issue.severity, message: issue.message });
    }
  }
  for (const issue of intelligence.factIntegrity.issues) {
    if (!issues.some((existing) => existing.code === issue.code)) {
      issues.push({ code: issue.code, severity: issue.severity, message: issue.message });
    }
  }
  if (content.description.trim().length < 80) {
    issues.push({
      code: "description_thin",
      severity: "REVIEW",
      message: "Описание слишком короткое для полноценной карточки; требуется редакторская проверка.",
    });
  }

  const verdict = issues.some((x) => x.severity === "BLOCK")
    ? "BLOCK"
    : issues.some((x) => x.severity === "REVIEW") ? "REVIEW" : "PASS";

  return { verdict, issues, intelligence };
}
