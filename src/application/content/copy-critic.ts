import type { ContentVersion } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import { validateContent } from "./content-validator.js";

export interface CritiqueIssue {
  code: string;
  severity: "INFO" | "REVIEW" | "BLOCK";
  message: string;
}

export interface CritiqueResult {
  verdict: "PASS" | "REVIEW" | "BLOCK";
  issues: CritiqueIssue[];
}

export function critiqueCopy(
  content: ContentVersion,
  facts: readonly VerifiedPropertyFact[],
): CritiqueResult {
  const validation = validateContent(content, facts);
  const issues: CritiqueIssue[] = validation.issues.map((code) => ({
    code,
    severity: validation.status === "BLOCKED" ? "BLOCK" : "REVIEW",
    message: code,
  }));

  if (content.description.trim().length < 80) {
    issues.push({
      code: "description_thin",
      severity: "REVIEW",
      message: "Описание слишком короткое для полноценной карточки; требуется редакторская проверка.",
    });
  }

  const adjectives = content.description.match(/\b(идеальн\w*|лучш\w*|уникальн\w*|роскошн\w*|выгодн\w*)\b/gi) ?? [];
  if (adjectives.length >= 3) {
    issues.push({
      code: "excessive_unverified_persuasion",
      severity: "REVIEW",
      message: "Текст перегружен оценочными формулировками; предпочтительнее проверяемые факты.",
    });
  }

  const verdict = issues.some((x) => x.severity === "BLOCK")
    ? "BLOCK"
    : issues.some((x) => x.severity === "REVIEW") ? "REVIEW" : "PASS";

  return { verdict, issues };
}
