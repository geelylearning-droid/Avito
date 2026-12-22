import type { ContentVersion, Property, UUID } from "../../domain/model.js";
import type { PropertyPassportVersion } from "../../domain/property-passport.js";
import { validateContent } from "./content-validator.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import type { CompetitorEditorialGuidanceItem } from "./competitor-editorial-guidance.js";
import type { BuyerBriefInput, ReadyLeadMagnet } from "./description-intelligence.js";
import type { ComplexMarketingProfile } from "../property/build-complex-marketing-profile.js";
import type { PassportSourceAuthority, PassportSourceKind, EvidenceClass } from "../../domain/property-passport.js";

export interface OwnerContextMaterial {
  artifactId: string; sourceId: string; sourceTitle: string;
  sourceKind: PassportSourceKind; sourceAuthority: PassportSourceAuthority; evidenceClass: EvidenceClass;
  capturedAt: string; sha256: string; text: string; truncated: boolean;
}
export interface OwnerContextSourceReference {
  artifactId: string; sourceId: string; sourceTitle: string; sha256: string;
  capturedAt: string; excerptCharacters: number; truncated: boolean;
}
export interface CopywriterPerformanceContext {
  scope: string;
  evidence: "OBSERVATIONAL_HYPOTHESIS";
  sampleSize: number;
  matchedCohorts: number;
  capturedThrough: string;
  hypotheses: Array<{
    feature: string;
    direction: "PRESENT_ASSOCIATED_WITH_HIGHER_CONVERSION" | "ABSENCE_ASSOCIATED_WITH_HIGHER_CONVERSION";
    adjustedDeltaPercentagePoints: number;
    sampleSize: number;
    confidence: "LOW" | "MEDIUM";
  }>;
}
export interface BrokerPersona {
  /** Public identity supplied by the authenticated agency/operator profile; never inferred. */
  fullName: string;
  role: string;
  companyName?: string;
  /** Concrete buyer-facing responsibility explicitly configured by the operator. */
  responsibility: string;
}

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
  /** Explicitly provisional buyer-task hypothesis; never a reported buyer need or public claim. */
  buyerHypothesis?: { statement: string; evidenceReferences: string[]; confidence: "LOW" | "MEDIUM" } | null;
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
  brokerPersona?: BrokerPersona;
  marketingProfile?: ComplexMarketingProfile;
  newBuild?: boolean;
  leadMagnetAssets?: readonly ReadyLeadMagnet[];
  /** Exact immutable passport version selected for this listing/copy run. */
  passportVersion?: PropertyPassportVersion;
  /** Exact values shown in the listing's structured characteristics section, when available. */
  displayedCharacteristics?: readonly string[];
  /** Optional per-object editorial angles; generic flows retain the standard three-angle default. */
  requiredAngles?: CopyVariant["angle"][];
  /** Owner-supplied research and prior material; context only, never admissible property evidence. */
  ownerContext?: readonly OwnerContextMaterial[];
  /** Segment-matched historical conversion hypotheses; observational only, never property evidence. */
  performanceContext?: CopywriterPerformanceContext;
}

export interface CopywriterModel {
  generate(input: {
    allowedFacts: Readonly<Record<string, string | number>>;
    audience?: string;
    searchIntent?: string;
    maxTitleLength?: number;
    /** Explicit market type from the application; NEW_BUILD CTA policy must not be inferred from sparse facts. */
    newBuild?: boolean;
    requiredAngles: CopyVariant["angle"][];
    editorialGuidance?: readonly CompetitorEditorialGuidanceItem[];
    buyerBrief?: BuyerBriefInput;
    brokerPersona?: BrokerPersona;
    marketingProfile?: ComplexMarketingProfile;
    leadMagnetAssets?: readonly ReadyLeadMagnet[];
    /** Exact values shown in structured listing characteristics for overlap review. */
    displayedCharacteristics?: readonly string[];
    ownerContext?: readonly OwnerContextMaterial[];
    performanceContext?: CopywriterPerformanceContext;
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
  const requiredAngles = input.requiredAngles?.length
    ? [...input.requiredAngles]
    : ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"] as CopyVariant["angle"][];
  const generated = await model.generate({
    allowedFacts: allowedFacts(input.facts),
    ...(input.audience ? { audience: input.audience } : {}),
    ...(input.searchIntent ? { searchIntent: input.searchIntent } : {}),
    ...(input.maxTitleLength !== undefined ? { maxTitleLength: input.maxTitleLength } : {}),
    ...(input.newBuild !== undefined ? { newBuild: input.newBuild } : {}),
    requiredAngles,
    ...(input.editorialGuidance?.length ? { editorialGuidance: input.editorialGuidance } : {}),
    ...(input.buyerBrief ? { buyerBrief: input.buyerBrief } : {}),
    ...(input.brokerPersona ? { brokerPersona: input.brokerPersona } : {}),
    ...(input.marketingProfile ? { marketingProfile: input.marketingProfile } : {}),
    ...(input.leadMagnetAssets?.length ? { leadMagnetAssets: input.leadMagnetAssets.map(({ kind, title, ready, approved, deliverable, deliverySla, deliverableSummary }) => ({ kind, title, ready, approved, deliverable, ...(deliverySla ? { deliverySla } : {}), ...(deliverableSummary ? { deliverableSummary } : {}) })) } : {}),
    ...(input.displayedCharacteristics?.length ? { displayedCharacteristics: input.displayedCharacteristics } : {}),
    ...(input.ownerContext?.length ? { ownerContext: input.ownerContext } : {}),
    ...(input.performanceContext ? { performanceContext: input.performanceContext } : {}),
  });
  return generated.filter((variant) => requiredAngles.includes(variant.angle));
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
      promptVersion: "copywriter-v9-conditional-first-screen-hook",
      ...(input.ownerContext?.length ? { ownerContextSources: input.ownerContext.map(({ artifactId, sourceId, sourceTitle, sha256, capturedAt, text, truncated }) => ({ artifactId, sourceId, sourceTitle, sha256, capturedAt, excerptCharacters: text.length, truncated })) } : {}),
      ...(input.buyerBrief ? { buyerBrief: {
        ...input.buyerBrief,
        ...(input.buyerBrief.hardRequirements ? { hardRequirements: [...input.buyerBrief.hardRequirements] } : {}),
        ...(input.buyerBrief.preferences ? { preferences: [...input.buyerBrief.preferences] } : {}),
        ...(input.buyerBrief.decisionCriteria ? { decisionCriteria: [...input.buyerBrief.decisionCriteria] } : {}),
        ...(input.buyerBrief.concerns ? { concerns: [...input.buyerBrief.concerns] } : {}),
        ...(input.buyerBrief.alternativesConsidered ? { alternativesConsidered: [...input.buyerBrief.alternativesConsidered] } : {}),
        ...(input.buyerBrief.reportedStatements ? { reportedStatements: [...input.buyerBrief.reportedStatements] } : {}),
        ...(input.buyerBrief.observedActions ? { observedActions: [...input.buyerBrief.observedActions] } : {}),
        ...(input.buyerBrief.inferences ? { inferences: [...input.buyerBrief.inferences] } : {}),
        ...(input.buyerBrief.hypotheses ? { hypotheses: [...input.buyerBrief.hypotheses] } : {}),
      } } : {}),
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
