import type { ContentVersion, Decision, Property } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "../content/content-engine.js";
import { generateCopyVariants, variantToContentVersion, type CopywriterInput, type CopywriterModel } from "../content/ai-copywriter.js";
import type { AvitoStrategyDiagnosis, StrategyLever } from "./avito-strategy.js";

export interface StrategyContentProposal {
  lever: StrategyLever;
  rationale: string;
  control: ContentVersion;
  treatment: ContentVersion;
  experimentFactor: "TITLE" | "DESCRIPTION" | "OFFER";
}

function factorFor(strategy: AvitoStrategyDiagnosis): StrategyContentProposal["experimentFactor"] | undefined {
  if (strategy.primaryLevers.includes("TITLE")) return "TITLE";
  if (strategy.primaryLevers.includes("OFFER")) return strategy.stage === "CONTACT_TO_QUALIFIED" ? "OFFER" : "DESCRIPTION";
  return undefined;
}

export async function proposeStrategyContent(input: {
  model: CopywriterModel;
  strategy: AvitoStrategyDiagnosis;
  decision: Decision;
  property: Property;
  current: ContentVersion;
  facts: readonly VerifiedPropertyFact[];
  maxTitleLength?: number;
  preferredFactor?: StrategyContentProposal["experimentFactor"];
}): Promise<StrategyContentProposal | undefined> {
  const hasUsableFacts = input.facts.some((fact) =>
    fact.provenance.source !== "ai" &&
    (fact.provenance.source !== "derived" || Boolean(fact.provenance.verifiedAt)),
  );
  if (!hasUsableFacts) return undefined;

  const factor = input.preferredFactor ?? factorFor(input.strategy);
  if (!factor) return undefined;

  const copyInput: CopywriterInput = {
    property: input.property,
    listingId: input.decision.listingId,
    facts: input.facts,
    ...(input.current.audience ? { audience: input.current.audience } : {}),
    ...(input.maxTitleLength ? { maxTitleLength: input.maxTitleLength } : {}),
  };
  const variants = await generateCopyVariants(input.model, copyInput);
  if (!variants.length) throw new Error("Copywriter returned no variants");

  let treatment: ContentVersion | undefined;
  for (const variant of variants) {
    const base = variantToContentVersion(variant, copyInput);
    const candidate: ContentVersion = factor === "TITLE"
      ? { ...base, description: input.current.description }
      : { ...base, title: input.current.title };
    const changed = factor === "TITLE"
      ? candidate.title.trim() !== input.current.title.trim()
      : candidate.description.trim() !== input.current.description.trim();
    if (changed) { treatment = candidate; break; }
  }
  if (!treatment) return undefined;
  // Enforce one-factor experiments at proposal time instead of relying on a later operator.
  return {
    lever: factor === "TITLE" ? "TITLE" : "OFFER",
    rationale: input.strategy.nextAction,
    control: input.current,
    treatment,
    experimentFactor: factor,
  };
}
