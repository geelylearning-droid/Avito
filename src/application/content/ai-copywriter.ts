import type { ContentVersion, Property, UUID } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";

export interface CopyVariant {
  angle: "FACT_FIRST" | "LIFESTYLE" | "INVESTMENT";
  title: string;
  description: string;
  usedFactKeys: string[];
}

export interface CopywriterInput {
  property: Property;
  listingId?: UUID;
  facts: readonly VerifiedPropertyFact[];
  audience?: string;
  maxTitleLength?: number;
}

export interface CopywriterModel {
  generate(input: {
    allowedFacts: Readonly<Record<string, string | number>>;
    audience?: string;
    maxTitleLength: number;
    requiredAngles: CopyVariant["angle"][];
  }): Promise<CopyVariant[]>;
}

function allowedFacts(facts: readonly VerifiedPropertyFact[]): Record<string, string | number> {
  return Object.fromEntries(
    facts
      .filter((fact) => fact.provenance.source !== "ai")
      .map((fact) => [fact.key, fact.value]),
  );
}

export async function generateCopyVariants(
  model: CopywriterModel,
  input: CopywriterInput,
): Promise<CopyVariant[]> {
  return model.generate({
    allowedFacts: allowedFacts(input.facts),
    ...(input.audience ? { audience: input.audience } : {}),
    maxTitleLength: input.maxTitleLength ?? 50,
    requiredAngles: ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"],
  });
}

export function variantToContentVersion(
  variant: CopyVariant,
  input: CopywriterInput,
): ContentVersion {
  const byKey = new Map(input.facts.map((fact) => [fact.key, fact]));
  const claims = variant.usedFactKeys.map((key) => {
    const fact = byKey.get(key);
    if (!fact || fact.provenance.source === "ai") {
      throw new Error(`Copy variant referenced unsupported fact: ${key}`);
    }
    return { claim: `${key}=${String(fact.value).trim()}`, provenance: fact.provenance };
  });

  return {
    id: crypto.randomUUID(),
    propertyId: input.property.id,
    ...(input.listingId ? { listingId: input.listingId } : {}),
    title: variant.title,
    description: variant.description,
    ...(input.audience ? { audience: input.audience } : {}),
    sellingPoints: [],
    claims,
    generator: { promptVersion: "copywriter-v1" },
    complianceStatus: "PENDING",
    createdAt: new Date().toISOString(),
  };
}
