import type { ContentVersion, Property, UUID } from "../../domain/model.js";
import type { PropertyPassportVersion } from "../../domain/property-passport.js";
import { validateContent } from "./content-validator.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import type { CompetitorEditorialGuidanceItem } from "./competitor-editorial-guidance.js";
import type { BuyerBriefInput, ReadyLeadMagnet } from "./description-intelligence.js";

export interface CopyVariantStrategyMap {
  /** Exact primary goal or a variant-specific requirement, preference, or concern from Buyer Brief; null when no brief was supplied. */
  buyerNeed: string | null;
  /** The variant's central buyer-facing argument; not a performance claim. */
  primaryArgument: string;
  /** Trusted fact keys that substantiate the argument and are also declared in usedFactKeys. */
  supportingFactKeys: string[];
  /** Exact concern from Buyer Brief, or null when no concern is addressed. */
  objectionAddressed: string | null;
  /** Short explanation of the order in which the copy develops the argument. */
  narrativeLogic: string;
}

export interface CopyVariant {
  angle: "FACT_FIRST" | "LIFESTYLE" | "INVESTMENT";
  strategyMap?: CopyVariantStrategyMap;
  title: string;
  description: string;
  usedFactKeys: string[];
}

export interface CopywriterInput {
  property: Property;
  listingId?: UUID;
  facts: readonly VerifiedPropertyFact[];
  audience?: string;
  searchIntent?: string;
  maxTitleLength?: number;
  editorialGuidance?: readonly CompetitorEditorialGuidanceItem[];
  buyerBrief?: BuyerBriefInput;
  newBuild?: boolean;
  leadMagnetAssets?: readonly ReadyLeadMagnet[];
  /** Exact immutable passport version selected for this listing/copy run. */
  passportVersion?: PropertyPassportVersion;
  /** Exact values shown in the listing's structured characteristics section, when available. */
  displayedCharacteristics?: readonly string[];
}

export interface CopywriterModel {
  generate(input: {
    allowedFacts: Readonly<Record<string, string | number>>;
    audience?: string;
    searchIntent?: string;
    maxTitleLength?: number;
    requiredAngles: CopyVariant["angle"][];
    editorialGuidance?: readonly CompetitorEditorialGuidanceItem[];
    buyerBrief?: BuyerBriefInput;
    leadMagnetAssets?: readonly ReadyLeadMagnet[];
    /** Exact values shown in structured listing characteristics for overlap review. */
    displayedCharacteristics?: readonly string[];
  }): Promise<CopyVariant[]>;
}

function isTrustedFact(fact: VerifiedPropertyFact): boolean {
  return fact.provenance.source !== "ai" &&
    (fact.provenance.source !== "derived" || !!fact.provenance.verifiedAt);
}

function allowedFacts(facts: readonly VerifiedPropertyFact[]): Record<string, string | number> {
  return Object.fromEntries(facts.filter(isTrustedFact).map((fact) => [fact.key, fact.value]));
}

export async function generateCopyVariants(
  model: CopywriterModel,
  input: CopywriterInput,
): Promise<CopyVariant[]> {
  return model.generate({
    allowedFacts: allowedFacts(input.facts),
    ...(input.audience ? { audience: input.audience } : {}),
    ...(input.searchIntent ? { searchIntent: input.searchIntent } : {}),
    ...(input.maxTitleLength !== undefined ? { maxTitleLength: input.maxTitleLength } : {}),
    requiredAngles: ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"],
    ...(input.editorialGuidance?.length ? { editorialGuidance: input.editorialGuidance } : {}),
    ...(input.buyerBrief ? { buyerBrief: input.buyerBrief } : {}),
    ...(input.leadMagnetAssets?.length ? { leadMagnetAssets: input.leadMagnetAssets.map(({ kind, title, ready, approved, deliverable, deliverySla, deliverableSummary }) => ({ kind, title, ready, approved, deliverable, ...(deliverySla ? { deliverySla } : {}), ...(deliverableSummary ? { deliverableSummary } : {}) })) } : {}),
    ...(input.displayedCharacteristics?.length ? { displayedCharacteristics: input.displayedCharacteristics } : {}),
  });
}

export function variantToContentVersion(
  variant: CopyVariant,
  input: CopywriterInput,
): ContentVersion {
  const byKey = new Map(input.facts.map((fact) => [fact.key, fact]));
  if (input.maxTitleLength !== undefined && variant.title.length > input.maxTitleLength) {
    throw new Error("Copy variant title exceeds maximum length");
  }
  const claims = variant.usedFactKeys.map((key) => {
    const fact = byKey.get(key);
    if (!fact || !isTrustedFact(fact)) {
      throw new Error(`Copy variant referenced unsupported fact: ${key}`);
    }
    return { claim: `${key}=${String(fact.value).trim()}`, provenance: fact.provenance };
  });

  const content: ContentVersion = {
    id: crypto.randomUUID(),
    propertyId: input.property.id,
    ...(input.listingId ? { listingId: input.listingId } : {}),
    title: variant.title,
    description: variant.description,
    ...(input.audience ? { audience: input.audience } : {}),
    sellingPoints: [],
    claims,
    generator: {
      promptVersion: "copywriter-v3-buyer-strategy-map",
      ...(variant.strategyMap ? { strategyMap: variant.strategyMap } : {}),
      ...(input.leadMagnetAssets?.length ? {
        leadMagnetAttestations: input.leadMagnetAssets.map((asset) => ({
          kind: asset.kind,
          title: asset.title,
          deliverableSummary: asset.deliverableSummary,
          deliverySla: asset.deliverySla,
          operationalEvidence: asset.operationalEvidence,
        })),
      } : {}),
    },
    complianceStatus: "PENDING",
    createdAt: new Date().toISOString(),
  };

  const validation = validateContent(content, input.facts);
  if (validation.status === "BLOCKED") {
    throw new Error(`Generated copy failed validation: ${validation.issues.join(",")}`);
  }
  return content;
}
