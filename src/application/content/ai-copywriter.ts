import type { ContentVersion, Property, UUID } from "../../domain/model.js";
import type { PropertyPassportVersion } from "../../domain/property-passport.js";
import { validateContent } from "./content-validator.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import type { CompetitorEditorialGuidanceItem } from "./competitor-editorial-guidance.js";
import type { BuyerBriefInput, ReadyLeadMagnet } from "./description-intelligence.js";
import type { ComplexMarketingProfile } from "../property/build-complex-marketing-profile.js";
import type { PassportSourceAuthority, PassportSourceKind, EvidenceClass } from "../../domain/property-passport.js";
import { isVerifiedFactExpressedInText } from "./semantic-intelligence.js";
import { requiredNewBuildCopyAngles } from "./copy-critic.js";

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
export type EditorialReferencePattern = "SADOVYE_KVARTALY" | "SHAGAL" | "PRIME_PARK" | "CONCISE_FACTUAL";
export type EditorialTrustPattern = "CIAN_EXPERT";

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
  /** Primary source-derived writing mechanism selected for this variant. */
  referencePattern?: EditorialReferencePattern;
  /** Optional adviser/trust layer, independent from the property narrative archetype. */
  trustPattern?: EditorialTrustPattern;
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

export interface BrokerPersona {
  /** Fictional or owner-supplied name; never inferred by the model. */
  fullName: string;
  role: string;
  /** Concrete responsibility as a noun phrase, so copy can stay gender-neutral without inventing pronouns. */
  responsibility: string;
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
  /** Optional explicit broker persona. Synthetic fixtures may use fictional identities. */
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

function objectionEvidenceIsGrounded(
  concern: string,
  variant: CopyVariant,
  facts: readonly VerifiedPropertyFact[],
): boolean {
  const normalized = concern.toLocaleLowerCase("ru");
  const rules: Array<{ concern: RegExp; factKey: RegExp }> = [
    { concern: /(?:ипотек|ежемесячн.{0,12}плат[её]ж|плат[её]ж)/u, factKey: /^(?:monthlyPaymentRubles|monthlyPayment|paymentAmount|mortgagePayment)$/i },
    { concern: /(?:ставк|процентн.{0,12}ставк)/u, factKey: /^(?:interestRate|mortgageRate|rate)$/i },
    { concern: /(?:первоначальн.{0,12}взнос|собственн.{0,12}средств)/u, factKey: /^(?:downPayment|downPaymentPercent|equityContribution)$/i },
    { concern: /(?:отделк|ремонт|white[ -]?box|чернов)/u, factKey: /^(?:finishComposition|finishDetails|finishPackage|finishItems|renovationMaterials)$/i },
    { concern: /(?:маршрут|школ|детск.{0,8}сад|останов|пешком)/u, factKey: /^(?:schoolRoute|schoolWalkRoute|schoolWalkTime|schoolTravelTime|kindergartenRoute|kindergartenWalkTime|stopWalkTime|routeToSchool)$/i },
    { concern: /(?:спальн|место для сна|пространств.{0,8}для сна|личн.{0,8}зон|отдельн.{0,12}комнат)/u, factKey: /^(?:bedroom(?:One|Two)?AreaM2|bedroomCount|layout)$/i },
    { concern: /(?:арендн.{0,12}ставк|аренд.{0,8}плат|доход.{0,8}аренд)/u, factKey: /^(?:rent|rentalRate|monthlyRent|rentRubles)$/i },
    { concern: /(?:вакант|простоя)/u, factKey: /^(?:vacancy|vacancyRate|occupancy|occupancyRate)$/i },
    { concern: /(?:налог)/u, factKey: /^(?:tax|taxes|taxRate)$/i },
    { concern: /(?:управлен|эксплуатационн.{0,8}расход|коммунальн)/u, factKey: /^(?:managementCost|operatingCost|maintenanceCost|utilitiesCost)$/i },
    { concern: /(?:окупаем|доходност|рентабельност|прибыл)/u, factKey: /^(?:yield|roi|paybackPeriod|netIncome|netReturn)$/i },
    { concern: /(?:цен|бюджет|стоимост)/u, factKey: /^(?:priceRubles|price|purchaseCost|budget)$/i },
  ];
  const matchingRules = rules.filter((item) => item.concern.test(normalized));
  if (matchingRules.length === 0) return false;
  const usedKeys = new Set(variant.usedFactKeys);
  const supportedKeys = new Set(variant.strategyMap?.supportingFactKeys ?? []);
  const sentences = variant.description.split(/(?<=[.!?])\s+/u);
  return matchingRules.every((rule) => facts.some((fact) => {
    if (!isTrustedFact(fact) || !usedKeys.has(fact.key) || !supportedKeys.has(fact.key) || !rule.factKey.test(fact.key)) return false;
    return sentences.some((sentence) => isVerifiedFactExpressedInText(fact, sentence));
  }));
}

function validatedStrategyMap(
  variant: CopyVariant,
  input: CopywriterInput,
): CopyVariantStrategyMap | undefined {
  const strategy = variant.strategyMap;
  if (!strategy) return undefined;
  const buyerBrief = input.buyerBrief;
  const allowedBuyerNeeds = [
    buyerBrief?.primaryGoal,
    ...(buyerBrief?.hardRequirements ?? []),
    ...(buyerBrief?.preferences ?? []),
    ...(buyerBrief?.concerns ?? []),
  ].filter((value): value is string => !!value?.trim());
  const exactBuyerNeed = allowedBuyerNeeds.find((value) => value.trim() === strategy.buyerNeed?.trim());
  const suppliedConcerns = buyerBrief?.concerns ?? [];
  const exactConcern = suppliedConcerns.find((concern) =>
    concern.trim() === strategy.objectionAddressed?.trim(),
  );
  return {
    ...strategy,
    buyerNeed: exactBuyerNeed ?? null,
    supportingFactKeys: strategy.supportingFactKeys.filter((key) =>
      variant.usedFactKeys.includes(key) && input.facts.some((fact) => fact.key === key && isTrustedFact(fact)),
    ),
    objectionAddressed: exactConcern && objectionEvidenceIsGrounded(exactConcern, variant, input.facts)
      ? exactConcern
      : null,
  };
}

export async function generateCopyVariants(
  model: CopywriterModel,
  input: CopywriterInput,
): Promise<CopyVariant[]> {
  const requiredAngles = input.requiredAngles?.length
    ? [...input.requiredAngles]
    : input.newBuild && input.buyerBrief
      ? requiredNewBuildCopyAngles(input.facts, input.buyerBrief)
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
      promptVersion: "copywriter-v9-reference-persona-lineage",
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
      ...(validatedStrategyMap(variant, input) ? { strategyMap: validatedStrategyMap(variant, input)! } : {}),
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
