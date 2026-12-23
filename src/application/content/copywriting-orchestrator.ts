import type { BuyerBriefInput } from "./description-intelligence.js";
import type { OwnerContextMaterial, BrokerPersona } from "./ai-copywriter.js";
import type { ComplexMarketingProfile } from "../property/build-complex-marketing-profile.js";

export const COPYWRITING_MASTER_SPEC_VERSION = "1.0";

export type CopywritingSkillId =
  | "FACT_GOVERNANCE"
  | "BUYER_JTBD"
  | "REFERENCE_CRAFT"
  | "NARRATIVE_ARCHITECTURE"
  | "HEADLINE"
  | "TRUST_AND_AGENT"
  | "NEW_BUILD_OFFER"
  | "EDITORIAL_FINISH";

interface SkillDefinition {
  id: CopywritingSkillId;
  instruction: string;
}

const CORE_SKILLS: readonly SkillDefinition[] = [
  { id: "FACT_GOVERNANCE", instruction: "FACT GOVERNANCE: Apply the canonical evidence, provenance and scope rules in the base editorial contract above. Do not create a second fact policy." },
  { id: "REFERENCE_CRAFT", instruction: "REFERENCE CRAFT: Apply the supplied EDITORIAL REFERENCE LIBRARY and REFERENCE-DRIVEN EDITORIAL LOGIC below. Transfer editorial decisions only; reference facts and identities are never listing facts." },
  { id: "HEADLINE", instruction: "HEADLINE: Apply the canonical title and first-screen rules above and the ANGLE STRATEGY below. Select one buyer-relevant verified differentiator without duplicating structured fields." },
  { id: "TRUST_AND_AGENT", instruction: "TRUST AND AGENT: Include a named personal broker only when a real configured agent profile for this listing is supplied. Use only verified name, role and responsibility. Never invent identity, company, credentials, personal promises or response times. If no profile exists, omit the broker block; the system must not claim the copy is fully personalized." },
  { id: "EDITORIAL_FINISH", instruction: "EDITORIAL FINISH: Apply the editorial pass defined above: make the argument coherent, explain practical use with concrete verbs, remove filler and repetition, and avoid a fixed paragraph template." },
];

const CONDITIONAL_SKILLS: readonly SkillDefinition[] = [
  { id: "BUYER_JTBD", instruction: "BUYER / JTBD: Apply CANONICAL BUYER / ICP / JTBD SYNTHESIS above. Explicit Buyer Brief priorities outrank segment hypotheses; public arguments still require exact supporting facts." },
  { id: "NARRATIVE_ARCHITECTURE", instruction: "NARRATIVE ARCHITECTURE: Apply the evidence-density and layer-selection rules in the reference library. Use only supported lot, building/complex, wider-location, finish or transaction layers; each paragraph must add a distinct decision-useful point." },
  { id: "NEW_BUILD_OFFER", instruction: "NEW_BUILD OFFER: use exactly the owner-selected primary lead magnet passed for this lot and bound to the current passport version. The final Avito-chat CTA must name its exact configured title and explain only its supplied buyer deliverable. Never default to a ЖК presentation or substitute another asset. If no valid owner-selected asset is supplied, do not invent a file or service; a truthful property-specific next step may remain in the draft, but acceptance must be NOT_READY." },
];

export interface CopywritingOrchestrationInput {
  newBuild?: boolean;
  audience?: string;
  searchIntent?: string;
  requiredAngles: readonly string[];
  allowedFacts: Readonly<Record<string, string | number>>;
  displayedCharacteristics?: readonly string[];
  buyerBrief?: BuyerBriefInput;
  brokerPersona?: BrokerPersona;
  marketingProfile?: ComplexMarketingProfile;
  ownerContext?: readonly OwnerContextMaterial[];
}

export interface CopywritingOrchestrationPlan {
  version: string;
  skills: CopywritingSkillId[];
  instructions: string;
}

export function resolveCopywritingSkills(input: CopywritingOrchestrationInput): CopywritingSkillId[] {
  const selected = new Set<CopywritingSkillId>(CORE_SKILLS.map((skill) => skill.id));
  if (input.buyerBrief || input.audience || input.searchIntent || input.ownerContext?.length || input.marketingProfile) selected.add("BUYER_JTBD");
  if (input.newBuild || input.marketingProfile || Object.keys(input.allowedFacts).some((key) =>
    /bedroom|kitchen|layout|courtyard|building|complex|school|kindergarten|walkTime/i.test(key),
  )) selected.add("NARRATIVE_ARCHITECTURE");
  if (input.newBuild) selected.add("NEW_BUILD_OFFER");
  const executionOrder: readonly CopywritingSkillId[] = [
    "FACT_GOVERNANCE", "BUYER_JTBD", "REFERENCE_CRAFT", "NARRATIVE_ARCHITECTURE",
    "HEADLINE", "NEW_BUILD_OFFER", "TRUST_AND_AGENT", "EDITORIAL_FINISH",
  ];
  return executionOrder.filter((id) => selected.has(id));
}

export function buildCopywritingOrchestrationPlan(input: CopywritingOrchestrationInput): CopywritingOrchestrationPlan {
  const definitions = new Map([...CORE_SKILLS, ...CONDITIONAL_SKILLS].map((skill) => [skill.id, skill]));
  const ordered = resolveCopywritingSkills(input).map((id) => definitions.get(id)).filter((skill): skill is SkillDefinition => !!skill);
  const fieldRules = [
    input.displayedCharacteristics?.length
      ? "Already displayed structured characteristics: " + input.displayedCharacteristics.join("; ") + ". Avoid restating these values."
      : "Assume structured fields may display property type, room count, area, floor, price and complex; do not restate them mechanically.",
  ];
  const contextRules = [
    input.buyerBrief ? "An explicit Buyer Brief is supplied and takes precedence over inferred personas." : "No explicit Buyer Brief is supplied; any buyer segment is a cautious internal hypothesis.",
    input.brokerPersona ? "A real configured broker persona is supplied; use only its exact name, role, optional company and responsibility in the personal trust layer." : "No configured broker profile is supplied; do not invent a named agent, company, credentials or personal responsibility. Mark publication readiness as requiring profile setup.",
    input.marketingProfile ? "A project marketing profile is supplied as positioning context, not as evidence for property claims." : "No marketing profile is supplied.",
    input.ownerContext?.length ? "Owner context is contextual research only; it is not evidence for facts about this exact property." : "No owner context materials are supplied.",
    "Requested editorial angles: " + input.requiredAngles.join(", ") + ". Keep each requested angle materially distinct without changing the buyer's real context.",
  ];
  const instructions = [
    "COPYWRITING ORCHESTRATOR — MASTER SPEC " + COPYWRITING_MASTER_SPEC_VERSION,
    "Apply these selected specialist skills in order; they are coordinated competencies in one generation pass, not separate agents or extra API calls.",
    ...ordered.map((skill) => skill.instruction),
    ...fieldRules,
    ...contextRules,
    "FINAL RECONCILIATION: Reconcile title, buyer task, opening, narrative, trust signal and CTA into one commercial argument. Factual integrity outranks stylistic ambition. If a selected skill cannot be supported by supplied data, omit that layer rather than inventing it.",
  ].join("\n\n");
  return { version: COPYWRITING_MASTER_SPEC_VERSION, skills: ordered.map((skill) => skill.id), instructions };
}

export function buildCopywritingOrchestrationInstructions(input: CopywritingOrchestrationInput): string {
  return buildCopywritingOrchestrationPlan(input).instructions;
}
