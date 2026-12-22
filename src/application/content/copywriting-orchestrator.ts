import type { BuyerBriefInput } from "./description-intelligence.js";
import type { OwnerContextMaterial } from "./ai-copywriter.js";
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
  { id: "FACT_GOVERNANCE", instruction: "FACT GOVERNANCE: Use only supplied trusted facts. Preserve exact lot/building/complex/location scope. Keep reported statements, observed actions, interpretations and hypotheses separate. Unsupported facts and buyer needs remain unknown." },
  { id: "REFERENCE_CRAFT", instruction: "REFERENCE CRAFT: Treat supplied references as examples of craft, not templates or evidence. Extract the reason an information block works, then adapt only the useful principle to this property's evidence. Never copy wording, facts, names or identities." },
  { id: "HEADLINE", instruction: "HEADLINE: Select one concrete verified differentiator relevant to the buyer's task. A number alone is not a benefit. The title and description opening must complement one another, not duplicate one another or structured fields." },
  { id: "TRUST_AND_AGENT", instruction: "TRUST AND AGENT: Include a named personal broker only when a real configured agent profile for this listing is supplied. Use only verified name, role and responsibility. Never invent identity, company, credentials, personal promises or response times. If no profile exists, omit the broker block; the system must not claim the copy is fully personalized." },
  { id: "EDITORIAL_FINISH", instruction: "EDITORIAL FINISH: Edit the whole listing as one coherent text. Put the main buyer-relevant point first; explain practical use with concrete verbs; remove filler, clichés, repetition, generic adjectives and AI transitions. Do not force a fixed paragraph count or template." },
];

const CONDITIONAL_SKILLS: readonly SkillDefinition[] = [
  { id: "BUYER_JTBD", instruction: "BUYER / JTBD: Use the explicit Buyer Brief before segment hypotheses. Choose one primary job and one relevant concern. Map each public argument to exact facts. Treat unconfirmed segment selection as a private hypothesis, never as a public buyer fact." },
  { id: "NARRATIVE_ARCHITECTURE", instruction: "NARRATIVE ARCHITECTURE: Choose the order from the property's strongest evidence. Possible layers include layout and daily use, building/complex environment, wider location, finish and transaction terms. Include only layers with evidence. Every paragraph must add a distinct decision-useful layer." },
  { id: "NEW_BUILD_OFFER", instruction: "NEW_BUILD OFFER: End with exactly one specific Avito-chat CTA offering the detailed presentation of this ЖК. This owner-selected offer is mandatory for new-build selling listings even if no presentation file is attached. Do not invent presentation contents, delivery timing or operational readiness." },
];

export interface CopywritingOrchestrationInput {
  newBuild?: boolean;
  audience?: string;
  searchIntent?: string;
  requiredAngles: readonly string[];
  allowedFacts: Readonly<Record<string, string | number>>;
  displayedCharacteristics?: readonly string[];
  buyerBrief?: BuyerBriefInput;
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
    "FIELD SEPARATION: The platform's structured fields are already visible to the buyer. Never repeat the exact complex name or listing price in description. Do not repeat displayed characteristics unless the practical interpretation adds genuinely new information.",
    input.displayedCharacteristics?.length
      ? "Already displayed structured characteristics: " + input.displayedCharacteristics.join("; ") + ". Avoid restating these values."
      : "Assume structured fields may display property type, room count, area, floor, price and complex; do not restate them mechanically.",
  ];
  const contextRules = [
    input.buyerBrief ? "An explicit Buyer Brief is supplied and takes precedence over inferred personas." : "No explicit Buyer Brief is supplied; any buyer segment is a cautious internal hypothesis.",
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
