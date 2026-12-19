import type { ContentVersion } from "../../domain/model.js";
import type { CopyVariant, CopywriterInput, CopywriterModel } from "./ai-copywriter.js";
import { generateCopyVariants, variantToContentVersion } from "./ai-copywriter.js";
import { critiqueCopy, type CritiqueResult } from "./copy-critic.js";
import { evaluateNewBuildCopyAcceptance, type NewBuildCopyAcceptanceReport } from "./newbuild-copy-acceptance.js";

export interface ReviewedContent {
  angle: CopyVariant["angle"];
  content: ContentVersion;
  critique: CritiqueResult;
  newBuildAcceptance?: NewBuildCopyAcceptanceReport;
}

export async function createReviewedVariants(
  model: CopywriterModel,
  input: CopywriterInput,
): Promise<ReviewedContent[]> {
  const variants = await generateCopyVariants(model, input);
  const uniqueAngles = new Set(variants.map((variant) => variant.angle));
  if (uniqueAngles.size !== variants.length) {
    throw new Error("Copywriter returned duplicate content angles");
  }

  return variants.map((variant) => {
    const content = variantToContentVersion(variant, input);
    const critique = critiqueCopy(content, input.facts, input.searchIntent, {
      newBuild: input.newBuild,
      ...(input.buyerBrief ? { buyerBrief: input.buyerBrief } : {}),
      ...(input.leadMagnetAssets ? { leadMagnetAssets: input.leadMagnetAssets } : {}),
      ...(input.passportVersion ? { passportVersion: input.passportVersion } : {}),
      ...(input.displayedCharacteristics ? { displayedCharacteristics: input.displayedCharacteristics } : {}),
      angle: variant.angle,
    });
    content.complianceStatus =
      critique.verdict === "BLOCK" ? "BLOCKED" :
      critique.verdict === "REVIEW" || critique.angleConformance?.status === "REVIEW" ? "REVIEW" : "PASSED";
    const newBuildAcceptance = input.newBuild
      ? evaluateNewBuildCopyAcceptance({
          content,
          facts: input.facts,
          ...(input.buyerBrief ? { buyerBrief: input.buyerBrief } : {}),
          ...(input.leadMagnetAssets ? { leadMagnetAssets: input.leadMagnetAssets } : {}),
          ...(input.passportVersion ? { passportVersion: input.passportVersion } : {}),
        })
      : undefined;
    if (newBuildAcceptance && newBuildAcceptance.status !== "READY") {
      content.complianceStatus = "BLOCKED";
    }
    return {
      angle: variant.angle,
      content,
      critique,
      ...(newBuildAcceptance ? { newBuildAcceptance } : {}),
    };
  });
}
