import type { ContentVersion } from "../../domain/model.js";
import { critiqueCopy, type CopyAngle, type CritiqueResult } from "./copy-critic.js";
import type { CopywriterInput } from "./ai-copywriter.js";

export interface EditedNewBuildReviewResult {
  critique: CritiqueResult;
  complianceStatus: ContentVersion["complianceStatus"];
  newBuildAcceptance: NonNullable<ContentVersion["generator"]>["newBuildAcceptance"];
  reviewedAt: string;
}

/**
 * Re-runs the same deterministic editorial and publication-readiness checks
 * used during generation, against one immutable, already-saved edited version.
 * It never regenerates text or calls the copywriter model.
 */
export function reviewEditedNewBuildContent(
  content: ContentVersion,
  input: CopywriterInput,
  angle: CopyAngle,
  asOf = new Date().toISOString(),
): EditedNewBuildReviewResult {
  const critique = critiqueCopy(content, input.facts, input.searchIntent, {
    newBuild: true,
    ...(input.buyerBrief ? { buyerBrief: input.buyerBrief } : {}),
    ...(input.leadMagnetAssets ? { leadMagnetAssets: input.leadMagnetAssets } : {}),
    ...(input.passportVersion ? { passportVersion: input.passportVersion } : {}),
    ...(input.brokerPersona ? { brokerPersona: input.brokerPersona } : {}),
    ...(input.displayedCharacteristics ? { displayedCharacteristics: input.displayedCharacteristics } : {}),
    ...(input.marketingProfile ? { marketingProfile: input.marketingProfile } : {}),
    angle,
  });
  const complianceStatus: ContentVersion["complianceStatus"] =
    critique.verdict === "BLOCK" ? "BLOCKED" :
      critique.verdict === "REVIEW" || critique.angleConformance?.status === "REVIEW" ? "REVIEW" : "PASSED";
  return {
    critique,
    complianceStatus,
    newBuildAcceptance: critique.newBuildAcceptance
      ? {
          status: critique.newBuildAcceptance.status,
          score: critique.newBuildAcceptance.score,
          maximumScore: critique.newBuildAcceptance.maximumScore,
          threshold: critique.newBuildAcceptance.threshold,
          hardBlockers: [...critique.newBuildAcceptance.hardBlockers],
          managerQuestions: [...critique.newBuildAcceptance.managerQuestions],
        }
      : undefined,
    reviewedAt: asOf,
  };
}
