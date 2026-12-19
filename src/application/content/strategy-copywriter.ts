import type { Property, UUID } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import type { CopyVariant, CopywriterModel } from "./ai-copywriter.js";
import type { AvitoStrategyDiagnosis, StrategyLever } from "../decisions/avito-strategy.js";

export interface StrategyCopyVariant extends CopyVariant {
  factor: "TITLE" | "DESCRIPTION" | "OFFER";
  hypothesis: string;
}

function contentFactor(levers: readonly StrategyLever[]): StrategyCopyVariant["factor"] | undefined {
  if (levers.includes("TITLE")) return "TITLE";
  if (levers.includes("OFFER")) return "OFFER";
  return undefined;
}

export async function generateStrategyCopyVariants(input: {
  model: CopywriterModel;
  strategy: AvitoStrategyDiagnosis;
  property: Property;
  listingId?: UUID;
  facts: readonly VerifiedPropertyFact[];
  audience?: string;
  maxTitleLength?: number;
}): Promise<StrategyCopyVariant[]> {
  const factor = contentFactor(input.strategy.primaryLevers);
  if (!factor) return [];

  const allowedFacts = Object.fromEntries(input.facts
    .filter((fact) => fact.provenance.source !== "ai" && (fact.provenance.source !== "derived" || !!fact.provenance.verifiedAt))
    .map((fact) => [fact.key, fact.value]));

  const variants = await input.model.generate({
    allowedFacts,
    ...(input.audience ? { audience: input.audience } : {}),
    ...(input.maxTitleLength !== undefined ? { maxTitleLength: input.maxTitleLength } : {}),
    requiredAngles: ["FACT_FIRST","LIFESTYLE","INVESTMENT"],
  });

  return variants.map((variant) => ({
    ...variant,
    factor,
    hypothesis: factor === "TITLE"
      ? "Более релевантный заголовок первого экрана повысит конверсию из показов в просмотры."
      : "Более ясный и релевантный оффер повысит конверсию из просмотров в обращения.",
  }));
}
