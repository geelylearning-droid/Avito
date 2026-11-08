import type { ContentVersion } from "../../domain/model.js";
import type { CopyVariant, CopywriterInput, CopywriterModel } from "./ai-copywriter.js";
import { generateCopyVariants, variantToContentVersion } from "./ai-copywriter.js";
import { critiqueCopy, type CritiqueResult } from "./copy-critic.js";

export interface ReviewedContent {
  angle: CopyVariant["angle"];
  content: ContentVersion;
  critique: CritiqueResult;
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
    const critique = critiqueCopy(content, input.facts, input.searchIntent);
    content.complianceStatus =
      critique.verdict === "BLOCK" ? "BLOCKED" :
      critique.verdict === "REVIEW" ? "REVIEW" : "PASSED";
    return { angle: variant.angle, content, critique };
  });
}
