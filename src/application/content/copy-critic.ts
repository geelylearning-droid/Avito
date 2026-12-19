import type { ContentVersion } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import { validateContent } from "./content-validator.js";
import { analyzeDescriptionIntelligence, type BuyerBriefInput, type DescriptionIntelligenceReport, type ReadyLeadMagnet } from "./description-intelligence.js";
import { evaluateNewBuildCopyAcceptance, type NewBuildCopyAcceptanceReport } from "./newbuild-copy-acceptance.js";

export interface CritiqueIssue {
  code: string;
  severity: "INFO" | "REVIEW" | "BLOCK";
  message: string;
}

export interface CritiqueResult {
  verdict: "PASS" | "REVIEW" | "BLOCK";
  issues: CritiqueIssue[];
  intelligence: DescriptionIntelligenceReport;
  newBuildAcceptance?: NewBuildCopyAcceptanceReport;
}

export function critiqueCopy(
  content: ContentVersion,
  facts: readonly VerifiedPropertyFact[],
  searchIntent?: string,
  options: { newBuild?: boolean; buyerBrief?: BuyerBriefInput; leadMagnetAssets?: readonly ReadyLeadMagnet[] } = {},
): CritiqueResult {
  const validation = validateContent(content, facts);
  const intelligence = analyzeDescriptionIntelligence({
    content,
    facts,
    ...(searchIntent ? { searchIntent } : {}),
    ...(options.buyerBrief ? { buyerBrief: options.buyerBrief } : {}),
    ...(options.leadMagnetAssets ? { leadMagnetAssets: options.leadMagnetAssets } : {}),
  });
  const newBuildAcceptance = options.newBuild
    ? evaluateNewBuildCopyAcceptance({ content, facts, ...(options.buyerBrief ? { buyerBrief: options.buyerBrief } : {}), ...(options.leadMagnetAssets ? { leadMagnetAssets: options.leadMagnetAssets } : {}) })
    : undefined;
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
  if (newBuildAcceptance && newBuildAcceptance.status !== "READY") {
    issues.push({
      code: "newbuild_copy_acceptance_failed",
      severity: "BLOCK",
      message: `Приёмка новостройки не пройдена: ${newBuildAcceptance.score}/10 (нужно 9/10), блокировки: ${newBuildAcceptance.hardBlockers.join(", ") || "недостаточно критериев"}.`,
    });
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

  return { verdict, issues, intelligence, ...(newBuildAcceptance ? { newBuildAcceptance } : {}) };
}
