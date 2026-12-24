import type { ContentVersion } from "../../domain/model.js";
import type { PropertyPassportVersion } from "../../domain/property-passport.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import { validateContent } from "./content-validator.js";
import {
  analyzeSemanticCoverage,
  isVerifiedFactExpressedInText,
  factContradictsText,
  verifiedFactSupportsPhrase,
  type CompetitorPhraseObservation,
  type SemanticAnalysis,
} from "./semantic-intelligence.js";

export interface ReadyLeadMagnet {
  kind: "PRESENTATION" | "PAYMENT_CALCULATION" | "VIDEO" | "FLOOR_PLAN" | "NEIGHBORHOOD_GUIDE" | "OTHER";
  title: string;
  ready: boolean;
  approved: boolean;
  deliverable: boolean;
  deliverySla?: string;
  deliverableSummary?: string;
  /** References the existing passport media/artifact; this is not a second asset registry. */
  operationalEvidence?: {
    passportMediaId: string;
    passportArtifactId: string;
    passportVersionId?: string;
    passportVersion?: number;
    assetLocator: string;
    sha256: string;
    /** Legacy optional metadata; not required for an owner-selected attached asset. */
    ownerId?: string;
    rightsStatus?: "CONFIRMED" | "PENDING" | "DENIED" | "UNKNOWN";
    approvalStatus?: "APPROVED" | "PENDING" | "REJECTED";
    approvedBy?: string;
    approvedAt?: string;
    validUntil?: string;
    deliveryChannels?: readonly ("AVITO_CHAT" | "EMAIL" | "OTHER")[];
    sla?: {
      duration: string;
      confirmedBy: string;
      confirmedAt: string;
      processRef: string;
    };
    /** Synthetic demo assets can never satisfy production readiness. */
    syntheticOnly?: true;
  };
}

/** An attached asset with a concrete buyer deliverable can be used without a separate approval or SLA workflow. */
export function isOperationallyReadyLeadMagnet(asset: ReadyLeadMagnet, _asOf = new Date().toISOString()): boolean {
  const evidence = asset.operationalEvidence;
  return !!asset.ready && !!asset.approved && !!asset.deliverable &&
    !!asset.deliverableSummary?.trim() &&
    !!evidence && evidence.syntheticOnly !== true &&
    !!evidence.passportMediaId.trim() && !!evidence.passportArtifactId.trim() &&
    /^[a-f0-9]{64}$/i.test(evidence.sha256) &&
    /^(?:https?:\/\/[^\s]+|artifact:[A-Za-z0-9_-]{1,128})$/i.test(evidence.assetLocator);
}
/**
 * Confirms that the selected lead-magnet asset and its artifact belong to the
 * exact immutable passport version used for this copy run. The owner-attached
 * asset itself is the offer declaration; no separate approval/SLA workflow is required.
 */
export function isLeadMagnetBoundToPassportVersion(
  asset: ReadyLeadMagnet,
  version: PropertyPassportVersion | undefined,
): boolean {
  const evidence = asset.operationalEvidence;
  if (!version || !evidence || version.status === "SUPERSEDED" ||
      version.id !== evidence.passportVersionId ||
      version.version !== evidence.passportVersion ||
      version.snapshot.passportId !== version.passportId) return false;

  const media = version.snapshot.media.find((item) => item.id === evidence.passportMediaId);
  const artifact = version.snapshot.artifacts.find((item) => item.id === evidence.passportArtifactId);
  const source = artifact && version.snapshot.sources.find((item) => item.id === artifact.sourceId);
  const mediaLabelAndSummary = ((media?.displayLabel ?? "") + " " + (media?.leadMagnet?.deliverableSummary ?? "")).toLocaleLowerCase("ru");
  const mediaLeadMagnetKind = media?.kind === "PRESENTATION" ? "PRESENTATION"
    : media?.kind === "VIDEO" ? "VIDEO"
      : media?.kind === "UNIT_PLAN" || media?.kind === "MASTER_PLAN" ? "FLOOR_PLAN"
        : media?.kind === "DOCUMENT" && /расч[её]т[^.!?\n]{0,40}платеж/.test(mediaLabelAndSummary) ? "PAYMENT_CALCULATION"
          : media?.kind === "OTHER" && /гид[^.!?\n]{0,30}район|инфраструктурн[^.!?\n]{0,20}гайд/.test(mediaLabelAndSummary) ? "NEIGHBORHOOD_GUIDE"
            : "OTHER";
  if (!media || !artifact || !source || mediaLeadMagnetKind !== asset.kind || media.artifactId !== artifact.id ||
      media.leadMagnet?.deliverableSummary !== asset.deliverableSummary ||
      media.sourceId !== artifact.sourceId ||
      artifact.sha256.toLowerCase() !== evidence.sha256.toLowerCase()) return false;

  const subjectExists = media.subjectScope === "COMPLEX"
    ? version.snapshot.complex.id === media.subjectId
    : media.subjectScope === "BUILDING"
      ? version.snapshot.buildings.some((item) => item.id === media.subjectId)
      : version.snapshot.lots.some((item) => item.id === media.subjectId);
  if (!subjectExists) return false;

  return evidence.assetLocator === "artifact:" + artifact.id ||
    (artifact.storageRef !== undefined && evidence.assetLocator === artifact.storageRef) ||
    (artifact.url !== undefined && evidence.assetLocator === artifact.url);
}

export type BuyerBriefNeedType = "PRIMARY_GOAL" | "HARD_REQUIREMENT" | "PREFERENCE" | "CONCERN";
export type BuyerEvidenceSource =
  | "BUYER_INTERVIEW" | "CRM_RECORD" | "AVITO_CHAT" | "CALL"
  | "VIEWING_FEEDBACK" | "MANAGER_NOTE" | "SEGMENT_RESEARCH" | "MULTIPLE" | "UNSPECIFIED";

/**
 * Buyer context is deliberately split by evidence quality. Reported statements
 * and observed actions are not the same as manager inferences or hypotheses.
 * None of these fields becomes a property fact or overrides passport evidence.
 */
export interface BuyerBriefInput {
  audienceContext?: string;
  situation?: string;
  trigger?: string;
  primaryGoal?: string;
  financialContext?: string;
  decisionProgress?: string;
  hardRequirements?: readonly string[];
  preferences?: readonly string[];
  decisionCriteria?: readonly string[];
  concerns?: readonly string[];
  alternativesConsidered?: readonly string[];
  reportedStatements?: readonly string[];
  observedActions?: readonly string[];
  inferences?: readonly string[];
  hypotheses?: readonly string[];
  evidenceSource?: BuyerEvidenceSource;
  evidenceCapturedAt?: string;
}
export interface BuyerBriefNeedResult {
  statement: string;
  classification: BuyerBriefNeedType;
  evidenceFactKeys: string[];
  evidenceGaps: string[];
  practicalQuestion: string;
  followUpQuestion: string;
  groundedCopyDirection?: string;
  evidenceStatus: "GROUNDED" | "NEEDS_VERIFICATION" | "AMBIGUOUS";
}
export interface BuyerBriefReport {
  supplied: boolean;
  audienceContext?: string;
  situation?: string;
  trigger?: string;
  primaryGoal?: string;
  financialContext?: string;
  decisionProgress?: string;
  hardRequirements?: readonly string[];
  preferences?: readonly string[];
  decisionCriteria?: readonly string[];
  concerns?: readonly string[];
  alternativesConsidered?: readonly string[];
  reportedStatements?: readonly string[];
  observedActions?: readonly string[];
  inferences?: readonly string[];
  hypotheses?: readonly string[];
  evidenceSource?: BuyerEvidenceSource;
  evidenceCapturedAt?: string;
  evidenceSeparation: {
    reportedCount: number;
    observedCount: number;
    inferredCount: number;
    hypothesisCount: number;
    limitation: string;
  };
  items: BuyerBriefNeedResult[];
  limitation: string;
}

export interface DescriptionQualityIssue {
  code: string;
  severity: "INFO" | "REVIEW" | "BLOCK";
  message: string;
}
export interface CharacteristicsOverlapReport {
  status: "PASS" | "REVIEW" | "NOT_CHECKED";
  repeatedCharacteristics: string[];
  limitation: string;
}
export interface FactIntegrityReport {
  status: "PASS" | "REVIEW" | "BLOCK";
  verifiedFactKeys: string[];
  declaredFactKeys: string[];
  unsupportedDeclaredClaims: string[];
  suspiciousNumericClaims: string[];
  unverifiedDescriptorClaims: string[];
  contradictoryFactClaims: string[];
  issues: DescriptionQualityIssue[];
}
export interface BuyerArgumentHypothesis {
  factKey: string;
  factValue: string | number;
  buyerNeed: string;
  practicalValue: string;
  argument: string;
  suggestedCopy: string;
  editorialDirection: string;
  status: "EXPRESSED" | "NOT_EXPRESSED";
  evidenceClass: "VERIFIED_FACT_EDITORIAL_HYPOTHESIS";
  effectiveness: "NOT_MEASURED";
  caveat: string;
}
export interface BuyerFactVerificationQuestion {
  factKey: string;
  buyerNeed: string;
  question: string;
  status: "MISSING" | "UNVERIFIED";
  reason: string;
  priority: "CRITICAL" | "HIGH" | "NORMAL";
  requirement: "HARD_REQUIREMENT" | "PREFERENCE" | "CONCERN" | "OPTIONAL_SIGNAL";
  priorityReason: string;
}
export interface BuyerFitReport {
  audience?: string;
  segment: "FAMILY" | "FIRST_HOME" | "INVESTMENT" | "PRACTICAL" | "GENERAL";
  relevantFactKeys: string[];
  expressedFactKeys: string[];
  notExpressedFactKeys: string[];
  argumentHypotheses: BuyerArgumentHypothesis[];
  verificationQuestions: BuyerFactVerificationQuestion[];
  status: "NOT_SET" | "NO_GROUNDED_EVIDENCE" | "GROUNDED_ARGUMENTS_PRESENT" | "GROUNDED_FACTS_NOT_EXPRESSED";
  limitation: string;
}
export type DescriptionQualityDimensionStatus = "GOOD" | "NEEDS_WORK" | "BLOCKED" | "NOT_ENOUGH_DATA";
export interface DescriptionQualityDimension {
  key: "FACTUAL_SUPPORT" | "BUYER_RELEVANCE" | "HOOK_SPECIFICITY" | "ARGUMENT_CHAIN" | "SEMANTIC_COVERAGE" | "READABILITY" | "CTA";
  label: string;
  status: DescriptionQualityDimensionStatus;
  explanation: string;
  recommendation: string;
  evidence: string[];
}

export interface DescriptionIntelligenceReport {
  semantic: SemanticAnalysis;
  buyerFit: BuyerFitReport;
  buyerBrief: BuyerBriefReport;
  quality: {
    dimensions: DescriptionQualityDimension[];
    issues: DescriptionQualityIssue[];
    hook: { present: boolean; type: "FACTUAL" | "GENERIC" | "MISSING"; opening: string };
    cta: { present: boolean; count: number; isFinal: boolean; examples: string[] };
    leadMagnet: { proposed: boolean; readyAssetCount: number; issues: string[] };
    readability: { sentenceCount: number; averageSentenceWords: number; longSentenceCount: number; longParagraphCount: number };
  };
  factIntegrity: FactIntegrityReport;
  characteristicsOverlap: CharacteristicsOverlapReport;
  verdict: "PASS" | "REVIEW" | "BLOCK";
  qualityDisclaimer: string;
}

const CTA_SENTENCE_PATTERNS = [
  /(?:^|[^а-яё])напиш[а-яё]*/i,
  /(?:^|[^а-яё])позвон[а-яё]*/i,
  /(?:^|[^а-яё])свяж[а-яё]*\s+с\s+нами/i,
  /(?:^|[^а-яё])зада[а-яё]*\s+вопрос/i,
  /(?:^|[^а-яё])запиш[а-яё]*\s+на\s+просмотр/i,
  /(?:^|[^а-яё])договор[а-яё]*\s+(?:о|на)\s+просмотр/i,
  /(?:^|[^а-яё])приходите\s+на\s+просмотр/i,
  /(?:^|[^а-яё])получ[а-яё]*[^.!?\n]{0,100}(?:презентац|видеообзор|планировк|материал|документ|подборк|каталог|гид|расч[её]т|прайс)/i,
  /(?:^|[^а-яё])уточн[а-яё]*/i,
  /(?:^|[^а-яё])спроси[а-яё]*/i,
];
const CTA_ACTIONS = /(?:^|[^а-яё])(?:напиш[а-яё]*|позвон[а-яё]*|свяж[а-яё]*|зада[а-яё]*|запиш[а-яё]*|приходите|договор[а-яё]+|получ[а-яё]*|уточн[а-яё]*|спроси[а-яё]*)(?=$|[^а-яё])/gi;

/** Returns only sentences recognized as CTA candidates; body copy is not part of CTA counting. */
export function extractCtaSentences(description: string): string[] {
  const sentences = description.split(/[.!?]+/u).map((part) => part.trim()).filter(Boolean);
  return sentences.filter((sentence) => CTA_SENTENCE_PATTERNS.some((pattern) => pattern.test(sentence)));
}

/** Counts primary buyer actions, not subordinate infinitives explaining how the action is fulfilled. */
export function countPrimaryCtaActions(text: string): number {
  return [...text.matchAll(CTA_ACTIONS)].filter((match) => {
    const prefix = text.slice(0, match.index ?? 0);
    return !/(?:чтобы|для)\s*$/i.test(prefix);
  }).length;
}
const GENERIC_CTA_PATTERNS = [
  /узнать\s+(?:подробнее|подробности)/i,
  /обсудить\s+(?:объект|квартир[уы]|планировк[уы])/i,
  /уточнить\s+детали/i,
  /связаться\s+с\s+нами/i,
  /напиш[а-яё]*\s+(?:нам|в\s+чат)\s*[.!?]*$/i,
  /зада[а-яё]*\s+вопрос[а-яё]*\s*[.!?]*$/i,
  /получить\s+консультаци[юя]/i,
];
const LEAD_MAGNET_OFFERS = [
  {
    kind: "PRESENTATION",
    pattern: /(?:^|[^а-яё])(?:пришл[а-яё]*|отправл[а-яё]*|вышл[а-яё]*|подготов[а-яё]*|получ[а-яё]*|запрос[а-яё]*)[^.!?\n]{0,80}(?:^|[^а-яё])презентац[а-яё]*/i,
    reverse: /(?:^|[^а-яё])презентац[а-яё]*[^.!?\n]{0,60}(?:^|[^а-яё])(?:пришл[а-яё]*|отправл[а-яё]*|вышл[а-яё]*|готов[а-яё]*|доступн[а-яё]*)/i,
  },
  {
    kind: "PAYMENT_CALCULATION",
    pattern: /(?:^|[^а-яё])(?:пришл[а-яё]*|отправл[а-яё]*|подготов[а-яё]*|сдела[а-яё]*|получ[а-яё]*)[^.!?\\n]{0,80}(?:^|[^а-яё])расч[её]т[^.!?\\n]{0,40}(?:платеж|платёж)/i,
    reverse: /(?:^|[^а-яё])расч[её]т[^.!?\\n]{0,40}(?:платеж|платёж)[^.!?\\n]{0,60}(?:^|[^а-яё])(?:готов[а-яё]*|доступн[а-яё]*|пришл[а-яё]*|отправл[а-яё]*)/i,
  },
  {
    kind: "VIDEO",
    pattern: /(?:^|[^а-яё])(?:пришл[а-яё]*|отправл[а-яё]*|вышл[а-яё]*|подготов[а-яё]*|получ[а-яё]*|запрос[а-яё]*)[^.!?\n]{0,80}(?:^|[^а-яё])видео(?:обзор|тур|ролик)?[а-яё]*/i,
    reverse: /(?:^|[^а-яё])видео(?:обзор|тур|ролик)?[а-яё]*[^.!?\n]{0,60}(?:^|[^а-яё])(?:пришл[а-яё]*|отправл[а-яё]*|вышл[а-яё]*|готов[а-яё]*|доступн[а-яё]*)/i,
  },
  {
    kind: "FLOOR_PLAN",
    pattern: /(?:^|[^а-яё])(?:пришл[а-яё]*|отправл[а-яё]*|вышл[а-яё]*|подготов[а-яё]*|получ[а-яё]*|запрос[а-яё]*)[^.!?\n]{0,80}(?:^|[^а-яё])(?:планировк[а-яё]*|схем[а-яё]* квартиры)/i,
    reverse: /(?:^|[^а-яё])(?:планировк[а-яё]*|схем[а-яё]* квартиры)[^.!?\n]{0,60}(?:^|[^а-яё])(?:пришл[а-яё]*|отправл[а-яё]*|вышл[а-яё]*|готов[а-яё]*|доступн[а-яё]*)/i,
  },
  {
    kind: "NEIGHBORHOOD_GUIDE",
    pattern: /(?:^|[^а-яё])(?:пришл[а-яё]*|отправл[а-яё]*|вышл[а-яё]*|подготов[а-яё]*|получ[а-яё]*|запрос[а-яё]*)[^.!?\n]{0,80}(?:^|[^а-яё])(?:гид[а-яё]* по району|инфраструктурн[а-яё]* гайд)/i,
    reverse: /(?:^|[^а-яё])(?:гид[а-яё]* по району|инфраструктурн[а-яё]* гайд)[^.!?\n]{0,60}(?:^|[^а-яё])(?:пришл[а-яё]*|отправл[а-яё]*|вышл[а-яё]*|готов[а-яё]*|доступн[а-яё]*)/i,
  },
] as const;
const GENERIC_OPENERS = /^(?:уютн[а-яё]*|светл[а-яё]*|просторн[а-яё]*|отличн[а-яё]*|прекрасн[а-яё]*|идеальн[а-яё]*|шикарн[а-яё]*|уникальн[а-яё]*|замечательн[а-яё]*)/i;
const FILLER = /(?:^|[^а-яё])(?:в настоящее время|на сегодняшний день|данный объект|имеется возможность|осуществляется продажа|представляем вашему вниманию|не упустите свой шанс|успейте приобрести|лучшее предложение)(?=$|[^а-яё])/i;
const EMPTY_ADJECTIVES = /(?:^|[^а-яё])(?:уютн[а-яё]*|шикарн[а-яё]*|идеальн[а-яё]*|уникальн[а-яё]*|прекрасн[а-яё]*|невероятн[а-яё]*|роскошн[а-яё]*|лучш[а-яё]*|выгодн[а-яё]*)(?=$|[^а-яё])/gi;

function normalizeCharacteristicText(value: string): string {
  return value.toLocaleLowerCase("ru")
    .replace(/ё/g, "е")
    .replace(/[–—−]/g, "-")
    .replace(/[^a-zа-я0-9.,%₽/ -]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}
function analyzeCharacteristicsOverlap(
  description: string,
  displayedCharacteristics: readonly string[] | undefined,
): CharacteristicsOverlapReport {
  if (!displayedCharacteristics?.length) {
    return {
      status: "NOT_CHECKED",
      repeatedCharacteristics: [],
      limitation: "Структурированные характеристики объявления не переданы; проверка пересечений не выполнялась.",
    };
  }
  const normalizedDescription = normalizeCharacteristicText(description);
  const repeatedCharacteristics = [...new Set(displayedCharacteristics
    .map((item) => item.trim())
    .filter((item) => item.length >= 3)
    .filter((item) => {
      const normalized = normalizeCharacteristicText(item);
      return normalized.length >= 3 && normalizedDescription.includes(normalized);
    }))];
  return {
    status: repeatedCharacteristics.length ? "REVIEW" : "PASS",
    repeatedCharacteristics,
    limitation: "Проверяется прямое и нормализованное текстовое повторение. Семантический пересказ характеристики требует отдельной редакторской оценки.",
  };
}

function isTrusted(fact: VerifiedPropertyFact): boolean {
  return fact.provenance.source !== "ai" &&
    (fact.provenance.source !== "derived" || !!fact.provenance.verifiedAt);
}
function normalizeNumber(value: string): string {
  return value.replace(/[\s\u00a0]/g, "").replace(",", ".");
}
function extractNumericClaims(text: string): string[] {
  return [...text.matchAll(/\b(?:\d{1,3}(?:[ \u00a0]\d{3})+|\d+)(?:[.,]\d+)?\s*(?:-?\s*комнатн[а-яё]*|м²|м2|кв\.?\s*м|этаж(?:е|а|ей|н[а-яё]*)?|минут[а-яё]*|км|лет|руб[а-яё]*|₽|%)/gi)]
    .map((match) => match[0].trim());
}
function numericClaimHasMatchingFact(claim: string, facts: readonly VerifiedPropertyFact[], fullText: string): boolean {
  const number = claim.match(/\d[\d \u00a0]*(?:[.,]\d+)?/)?.[0];
  if (!number) return false;
  const normalized = normalizeNumber(number);
  const lower = claim.toLocaleLowerCase("ru");
  const position = fullText.indexOf(claim);
  const contextWindow = fullText.slice(Math.max(0, position - 80), Math.max(0, position)).toLocaleLowerCase("ru");
  const sentenceBoundary = Math.max(
    contextWindow.lastIndexOf("."), contextWindow.lastIndexOf("!"),
    contextWindow.lastIndexOf("?"), contextWindow.lastIndexOf(";"),
    contextWindow.lastIndexOf("\\n"),
  );
  const context = contextWindow.slice(sentenceBoundary + 1);
  let eligible: VerifiedPropertyFact[];
  if (/комнатн/i.test(lower)) {
    eligible = facts.filter((fact) => fact.key === "rooms");
  } else if (/(?:м²|м2|кв\.?\s*м)/i.test(lower)) {
    const bedroomContext = /спальн/i.test(context);
    const kitchenContext = /кухн|кухон/i.test(context);
    // A sentence can mention both the bedroom and kitchen-living area.
    // Match each number against every relevant area key in that context.
    eligible = facts.filter((fact) =>
      fact.key === "areaM2" ||
      (bedroomContext && ["bedroomAreaM2", "bedroomOneAreaM2", "bedroomTwoAreaM2"].includes(fact.key)) ||
      (kitchenContext && ["kitchenAreaM2", "kitchenLivingAreaM2", "layout"].includes(fact.key)),
    );
  } else if (/этаж/i.test(lower)) {
    eligible = facts.filter((fact) => /этаж(?:ей|н)/i.test(lower)
      ? fact.key === "floorsTotal"
      : fact.key === "floor");
  } else if (/(?:минут|км)/i.test(lower)) {
    const parkContext = /парк/i.test(context);
    const schoolContext = /школ/i.test(context);
    eligible = facts.filter((fact) =>
      /transport|distance|metro|walk/i.test(fact.key) ||
      (parkContext && /park/i.test(fact.key)) ||
      (schoolContext && /school/i.test(fact.key)),
    );
  } else if (/(?:руб|₽)/i.test(lower)) {
    eligible = facts.filter((fact) => /price|cost|budget/i.test(fact.key));
  } else if (/лет/i.test(lower)) {
    eligible = facts.filter((fact) => /age|year|built/i.test(fact.key));
  } else {
    eligible = facts.filter((fact) => /yield|roi|rate|percent/i.test(fact.key));
  }
  return eligible.some((fact) => {
    const values = String(fact.value).match(/\d+(?:[.,]\d+)?/g) ?? [];
    return values.some((value) => normalizeNumber(value) === normalized);
  });
}
function suggestedCopyForFact(fact: VerifiedPropertyFact): string {
  const value = String(fact.value).trim();
  if (!value) return "";
  if (fact.key === "rooms" && /^\d+$/.test(value)) return value + "-комнатная квартира.";
  if (fact.key === "areaM2" && /^\d+(?:[.,]\d+)?$/.test(value)) return "Общая площадь — " + value + " м².";
  if (fact.key === "kitchenAreaM2" && /^\d+(?:[.,]\d+)?$/.test(value)) {
    const formatted = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(Number(value));
    return "Площадь кухни — " + formatted + " м².";
  }
  if (fact.key === "bedroomAreaM2" && /^\d+(?:[.,]\d+)?$/.test(value)) {
    const formatted = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(Number(value));
    return "Площадь спальни — " + formatted + " м².";
  }
  if (fact.key === "pricePerM2" && /^\d+(?:[.,]\d+)?$/.test(value)) {
    const formatted = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(Number(value));
    return "Цена за квадратный метр — " + formatted + " ₽/м².";
  }
  if (fact.key === "floor") return "Этаж квартиры — " + value + ".";
  if (fact.key === "floorsTotal") return "Этажность дома — " + value + ".";
  if (fact.key === "balcony" && /^(?:есть|да|true|1)$/i.test(value)) return "В квартире есть балкон.";
  if (fact.key === "balcony" && /^(?:нет|false|0|отсутствует)$/i.test(value)) return "Балкона нет.";
  if (fact.key === "loggia" && /^(?:есть|да|true|1)$/i.test(value)) return "В квартире есть лоджия.";
  if (fact.key === "loggia" && /^(?:нет|false|0|отсутствует)$/i.test(value)) return "Лоджии нет.";
  return /[.!?]$/.test(value) ? value : value + ".";
}

const BUYER_BRIEF_FACT_HINTS: readonly { pattern: RegExp; keys: readonly string[]; practicalQuestion: string }[] = [
  { pattern: /планировк|комнат|зон|пространств|спальн/i, keys: ["layout", "rooms", "areaM2", "kitchenAreaM2", "bedroomAreaM2", "bedroomOneAreaM2", "bedroomTwoAreaM2", "kitchenLivingAreaM2"], practicalQuestion: "Как подтверждённые характеристики помогают оценить организацию пространства?" },
  { pattern: /цен.{0,30}(?:за\s*(?:кв(?:адратн[а-яё]*)?\.?\s*)?м(?:етр)?|м²)|(?:за\s*(?:кв(?:адратн[а-яё]*)?\.?\s*)?м(?:етр)?|м²).{0,30}цен/i, keys: ["pricePerM2"], practicalQuestion: "Какова подтверждённая цена за квадратный метр и на какую общую стоимость она опирается?" },
  { pattern: /площад|метраж|квадрат/i, keys: ["areaM2", "kitchenAreaM2", "bedroomAreaM2", "bedroomOneAreaM2", "bedroomTwoAreaM2", "kitchenLivingAreaM2"], practicalQuestion: "Соответствует ли подтверждённая площадь запросу покупателя?" },
  { pattern: /цен|стоим|бюджет|платеж/i, keys: ["priceRubles", "price"], practicalQuestion: "Какова актуальная подтверждённая стоимость объекта?" },
  { pattern: /ремонт|отделк|состояни|готовност/i, keys: ["renovation", "finish", "condition", "finishMaterial", "finishType", "flooringMaterial", "wallFinish", "bathroomFinish"], practicalQuestion: "Какое состояние объекта подтверждено осмотром или документами?" },
  { pattern: /техник|оборудован|комплект|оста[её]тся|мебел|встроенн/i, keys: ["equipment", "kitchenEquipment", "appliances", "furniture", "customFurniture", "builtInFurniture"], practicalQuestion: "Какая техника и мебель действительно установлены и остаются в квартире? Укажите только подтверждённые позиции." },
  { pattern: /транспорт|метро|дорог|маршрут|времени в пути/i, keys: ["transport", "metro", "distance"], practicalQuestion: "Какой маршрут и время в пути подтверждены и каким способом измерены?" },
  { pattern: /аренд|доход|инвест|окупаем/i, keys: ["rent", "rental", "rentalIncome", "priceRubles"], practicalQuestion: "Какие фактические данные подтверждают этот сценарий? Цена и аренда должны оцениваться раздельно." },
  { pattern: /этаж|лифт/i, keys: ["floor", "floorsTotal", "elevator"], practicalQuestion: "Какие характеристики этажа и дома подтверждены?" },
  { pattern: /школ|садик|детск|инфраструктур|парк/i, keys: ["school", "kindergarten", "infrastructure", "park"], practicalQuestion: "Какой конкретный объект инфраструктуры и маршрут до него подтверждены?" },
  { pattern: /кладов|хранен|гардероб/i, keys: ["storage", "pantry", "wardrobe"], practicalQuestion: "Есть ли подтверждённое отдельное место для хранения?" },
];

function analyzeBuyerBrief(
  brief: BuyerBriefInput | undefined,
  facts: readonly VerifiedPropertyFact[],
): BuyerBriefReport {
  if (!brief) {
    return {
      supplied: false,
      evidenceSeparation: {
        reportedCount: 0,
        observedCount: 0,
        inferredCount: 0,
        hypothesisCount: 0,
        limitation: "Сведения о конкретном покупателе не предоставлены.",
      },
      items: [],
      limitation: "Buyer Brief не задан. Используются только общие эвристики BuyerFit; они не описывают конкретного покупателя.",
    };
  }
  const trusted = (fact: VerifiedPropertyFact): boolean =>
    fact.provenance.source !== "ai" &&
    (fact.provenance.source !== "derived" || !!fact.provenance.verifiedAt);
  const items: BuyerBriefNeedResult[] = [];
  const add = (values: readonly string[] | undefined, classification: BuyerBriefNeedType): void => {
    for (const raw of values ?? []) {
      const statement = raw.trim();
      if (!statement) continue;
      const hint = BUYER_BRIEF_FACT_HINTS.find((entry) => entry.pattern.test(statement));
      let candidateKeys = hint?.keys ?? [];
      const normalizedStatement = statement.toLocaleLowerCase("ru");
      if (/цен/.test(normalizedStatement) && /(?:за\s*(?:кв(?:адратн[а-яё]*)?\.?\s*)?м(?:етр)?|м²)/.test(normalizedStatement)) {
        candidateKeys = ["pricePerM2"];
      } else if (/(?:площад|метраж|квадрат)/.test(normalizedStatement) && /кухн/.test(normalizedStatement)) {
        candidateKeys = ["kitchenAreaM2", "kitchenLivingAreaM2"];
      }
      const matching = facts.filter((fact) => candidateKeys.includes(fact.key));
      const trustedByKey = new Map<string, VerifiedPropertyFact[]>();
      for (const fact of matching) {
        const rows = trustedByKey.get(fact.key) ?? [];
        rows.push(fact);
        trustedByKey.set(fact.key, rows);
      }
      const unambiguous = [...trustedByKey.entries()]
        .filter(([, rows]) => rows.length === 1 && trusted(rows[0]!))
        .map(([key, rows]) => ({ key, fact: rows[0]! }));
      const ambiguousKeys = [...trustedByKey.entries()]
        .filter(([, rows]) => rows.length > 1 || (rows.length === 1 && !trusted(rows[0]!)))
        .map(([key]) => key);
      const evidenceFactKeys = unambiguous.map((entry) => entry.key);
      const evidenceGaps = candidateKeys.filter((key) => !evidenceFactKeys.includes(key));
      const practicalQuestion = hint?.practicalQuestion ?? "Какой проверяемый факт объекта может подтвердить или опровергнуть это требование?";
      const evidenceStatus: BuyerBriefNeedResult["evidenceStatus"] = ambiguousKeys.length
        ? "AMBIGUOUS"
        : evidenceFactKeys.length ? "GROUNDED" : "NEEDS_VERIFICATION";
      const followUpQuestion = evidenceStatus === "GROUNDED"
        ? "Подтвердите, что указанные характеристики актуальны и относятся именно к этому объекту."
        : "Какой документ, осмотр или иной проверяемый источник подтвердит или опровергнет это условие?";
      const result: BuyerBriefNeedResult = {
        statement,
        classification,
        evidenceFactKeys,
        evidenceGaps,
        practicalQuestion,
        followUpQuestion,
        evidenceStatus,
      };
      if (evidenceFactKeys.length) {
        result.groundedCopyDirection = "Можно нейтрально раскрыть подтверждённые характеристики (" + evidenceFactKeys.join(", ") + "), не обещая, что они автоматически решают задачу покупателя.";
      }
      items.push(result);
    }
  };
  // The primary goal is the top-level job to be done; analyze it alongside
  // requirements and concerns so the manager sees which supplied facts support it.
  add(brief.primaryGoal ? [brief.primaryGoal] : undefined, "PRIMARY_GOAL");
  add(brief.hardRequirements, "HARD_REQUIREMENT");
  add(brief.preferences, "PREFERENCE");
  add(brief.decisionCriteria, "PREFERENCE");
  add(brief.concerns, "CONCERN");
  return {
    supplied: true,
    ...(brief.audienceContext?.trim() ? { audienceContext: brief.audienceContext.trim() } : {}),
    ...(brief.situation?.trim() ? { situation: brief.situation.trim() } : {}),
    ...(brief.trigger?.trim() ? { trigger: brief.trigger.trim() } : {}),
    ...(brief.primaryGoal?.trim() ? { primaryGoal: brief.primaryGoal.trim() } : {}),
    ...(brief.financialContext?.trim() ? { financialContext: brief.financialContext.trim() } : {}),
    ...(brief.decisionProgress?.trim() ? { decisionProgress: brief.decisionProgress.trim() } : {}),
    ...(brief.hardRequirements?.length ? { hardRequirements: [...brief.hardRequirements] } : {}),
    ...(brief.preferences?.length ? { preferences: [...brief.preferences] } : {}),
    ...(brief.decisionCriteria?.length ? { decisionCriteria: [...brief.decisionCriteria] } : {}),
    ...(brief.concerns?.length ? { concerns: [...brief.concerns] } : {}),
    ...(brief.alternativesConsidered?.length ? { alternativesConsidered: [...brief.alternativesConsidered] } : {}),
    ...(brief.reportedStatements?.length ? { reportedStatements: [...brief.reportedStatements] } : {}),
    ...(brief.observedActions?.length ? { observedActions: [...brief.observedActions] } : {}),
    ...(brief.inferences?.length ? { inferences: [...brief.inferences] } : {}),
    ...(brief.hypotheses?.length ? { hypotheses: [...brief.hypotheses] } : {}),
    ...(brief.evidenceSource ? { evidenceSource: brief.evidenceSource } : {}),
    ...(brief.evidenceCapturedAt ? { evidenceCapturedAt: brief.evidenceCapturedAt } : {}),
    evidenceSeparation: {
      reportedCount: brief.reportedStatements?.length ?? 0,
      observedCount: brief.observedActions?.length ?? 0,
      inferredCount: brief.inferences?.length ?? 0,
      hypothesisCount: brief.hypotheses?.length ?? 0,
      limitation: "REPORTED и OBSERVED — сведения из указанного источника; INFERRED — интерпретация менеджера; HYPOTHESIS — непроверенное предположение. Ни одна категория не является фактом объекта и не заменяет проверку паспорта.",
    },
    items,
    limitation: "Buyer Brief отражает ввод оператора. Сопоставление с фактами — редакционная подсказка, а не доказательство удовлетворённости покупателя или эффективности объявления.",
  };
}

function analyzeBuyerFit(content: ContentVersion, facts: readonly VerifiedPropertyFact[], buyerBrief?: BuyerBriefInput): BuyerFitReport {
  const audience = content.audience?.trim();
  if (!audience && !buyerBrief) {
    return {
      segment: "GENERAL", relevantFactKeys: [], expressedFactKeys: [], notExpressedFactKeys: [], argumentHypotheses: [], verificationQuestions: [],
      status: "NOT_SET",
      limitation: "Целевая аудитория и Buyer Brief не заданы; сегментная релевантность не оценивалась.",
    };
  }
  // An explicit Buyer Brief must still drive fact-priority questions even when
  // no broad audience label was supplied. In that case use GENERAL only as the
  // neutral fallback; never infer a demographic segment from individual needs.
  const normalized = [audience, buyerBrief?.audienceContext].filter(Boolean).join(" ").toLocaleLowerCase("ru");
  const segment: BuyerFitReport["segment"] =
    /семь|дет|родител|семейн/.test(normalized) ? "FAMILY" :
    /перв|молод|стартов/.test(normalized) ? "FIRST_HOME" :
    /инвест|аренд|доходност/.test(normalized) ? "INVESTMENT" :
    /практич|планировк|функционал/.test(normalized) ? "PRACTICAL" : "GENERAL";
  const patterns: Record<BuyerFitReport["segment"], RegExp[]> = {
    FAMILY: [/^rooms$/, /^areaM2$/, /^kitchenAreaM2$/, /^layout$/, /^school/, /^kindergarten/, /^park$/, /^infrastructure/, /^transport/, /^balcony$/, /^loggia$/],
    FIRST_HOME: [/^price/, /^areaM2$/, /^renovation$/, /^finish$/, /^condition$/, /^transport/, /^complex$/],
    INVESTMENT: [/^price/, /^rent/, /^rental/, /^transport/, /^complex$/, /^district$/, /^areaM2$/],
    PRACTICAL: [/^layout$/, /^areaM2$/, /^kitchenAreaM2$/, /^condition$/, /^renovation$/, /^storage/, /^transport/, /^floor$/],
    GENERAL: [/^rooms$/, /^areaM2$/, /^layout$/, /^renovation$/, /^transport/, /^complex$/],
  };
  const verificationTargets: Record<BuyerFitReport["segment"], string[]> = {
    FAMILY: ["school", "kindergarten", "park", "layout", "transport"],
    FIRST_HOME: ["priceRubles", "renovation", "condition", "transport"],
    INVESTMENT: ["priceRubles", "rent", "transport", "areaM2"],
    PRACTICAL: ["layout", "areaM2", "condition", "floor", "storage", "transport"],
    GENERAL: ["rooms", "areaM2", "layout", "renovation", "transport"],
  };
  const verificationPrompts: Record<string, { buyerNeed: string; question: string }> = {
    school: { buyerNeed: "проверить доступность школы", question: "Есть ли рядом конкретная школа? Если да, укажите название и проверенный маршрут или расстояние; если нет — зафиксируйте отсутствие." },
    kindergarten: { buyerNeed: "проверить доступность детского сада", question: "Есть ли рядом конкретный детский сад? Укажите название и проверенный маршрут или расстояние, если это подтверждено." },
    park: { buyerNeed: "оценить доступность прогулочной зоны", question: "Какой конкретный парк находится рядом и как до него добраться? Укажите только проверенный маршрут или расстояние." },
    layout: { buyerNeed: "понять организацию пространства", question: "Есть ли актуальная планировка или схема, по которой можно подтвердить расположение комнат и функциональных зон?" },
    transport: { buyerNeed: "оценить повседневную логистику", question: "Какой конкретный маршрут до транспорта подтверждён? Уточните способ передвижения и проверенное время или расстояние." },
    priceRubles: { buyerNeed: "сопоставить стоимость с бюджетом", question: "Какова актуальная цена объекта и когда она была подтверждена?" },
    pricePerM2: { buyerNeed: "сопоставить цену квадратного метра с рынком", question: "Какова цена за квадратный метр, как она рассчитана и на какую общую стоимость и площадь опирается?" },
    renovation: { buyerNeed: "оценить состояние отделки", question: "Какое состояние ремонта подтверждено осмотром или актуальными материалами?" },
    condition: { buyerNeed: "понять объём возможных работ", question: "Какие особенности текущего состояния квартиры подтверждены осмотром? Не используйте обобщение «заезжай и живи» без проверки." },
    rent: { buyerNeed: "проверить арендный сценарий", question: "Есть ли подтверждённые данные о фактической аренде сопоставимого объекта? Укажите источник и период; не прогнозируйте доход без данных." },
    areaM2: { buyerNeed: "сопоставить метраж с потребностью", question: "Какова общая площадь квартиры и каким источником она подтверждена?" },
    rooms: { buyerNeed: "сопоставить комнатность со сценарием покупателя", question: "Какое число комнат подтверждено документами или актуальной планировкой?" },
    floor: { buyerNeed: "оценить расположение квартиры в доме", question: "Какой этаж у квартиры и сколько этажей в доме? Проверьте оба значения отдельно." },
    storage: { buyerNeed: "оценить места для хранения", question: "Есть ли отдельная кладовая или гардеробная? Уточните тип и подтверждённое наличие." },
    elevator: { buyerNeed: "проверить наличие лифта", question: "Есть ли в доме лифт? Уточните тип лифта и источник подтверждения; не делайте выводов о его доступности или исправности без проверки." },
  };
  const priorityRules: Record<BuyerFitReport["segment"], Record<string, { priority: BuyerFactVerificationQuestion["priority"]; requirement: BuyerFactVerificationQuestion["requirement"]; reason: string }>> = {
    FAMILY: {
      layout: { priority: "CRITICAL", requirement: "HARD_REQUIREMENT", reason: "Без подтверждённой планировки нельзя надёжно оценить пригодность пространства для семьи." },
      school: { priority: "HIGH", requirement: "PREFERENCE", reason: "Школа может быть важна для семейного сценария, но её значимость зависит от конкретной семьи." },
      kindergarten: { priority: "HIGH", requirement: "PREFERENCE", reason: "Детский сад важен не каждой семье; уточнение помогает оценить конкретный маршрут." },
      transport: { priority: "HIGH", requirement: "PREFERENCE", reason: "Маршрут влияет на повседневную логистику, но предпочтения покупателя индивидуальны." },
      park: { priority: "NORMAL", requirement: "OPTIONAL_SIGNAL", reason: "Прогулочная инфраструктура может быть преимуществом, но не является обязательным критерием для всех семей." },
    },
    FIRST_HOME: {
      priceRubles: { priority: "CRITICAL", requirement: "HARD_REQUIREMENT", reason: "Без актуальной цены нельзя сопоставить объект с бюджетом покупателя." },
      condition: { priority: "HIGH", requirement: "HARD_REQUIREMENT", reason: "Состояние определяет возможный объём дополнительных вложений и работ." },
      renovation: { priority: "HIGH", requirement: "PREFERENCE", reason: "Состояние отделки важно для оценки готовности объекта, но зависит от планов покупателя." },
      transport: { priority: "NORMAL", requirement: "PREFERENCE", reason: "Транспортная доступность помогает оценить ежедневные маршруты." },
    },
    INVESTMENT: {
      priceRubles: { priority: "CRITICAL", requirement: "HARD_REQUIREMENT", reason: "Входная стоимость необходима для любой последующей оценки инвестиционного сценария." },
      rent: { priority: "HIGH", requirement: "HARD_REQUIREMENT", reason: "Без подтверждённых арендных данных нельзя обоснованно оценивать доходный сценарий." },
      transport: { priority: "NORMAL", requirement: "PREFERENCE", reason: "Локация может влиять на арендный сценарий, но сама по себе не доказывает спрос." },
      areaM2: { priority: "NORMAL", requirement: "PREFERENCE", reason: "Метраж помогает сегментировать объект, но не заменяет данные о фактической аренде." },
    },
    PRACTICAL: {
      layout: { priority: "CRITICAL", requirement: "HARD_REQUIREMENT", reason: "Планировка — центральный критерий оценки функциональности пространства." },
      areaM2: { priority: "HIGH", requirement: "HARD_REQUIREMENT", reason: "Метраж нужен для сопоставления доступного пространства с практическими задачами." },
      condition: { priority: "HIGH", requirement: "HARD_REQUIREMENT", reason: "Состояние определяет, какие работы могут потребоваться." },
      floor: { priority: "NORMAL", requirement: "PREFERENCE", reason: "Этаж важен для части покупателей, но предпочтение индивидуально." },
      storage: { priority: "NORMAL", requirement: "OPTIONAL_SIGNAL", reason: "Места хранения могут быть полезны, но не обязательны для каждого сценария." },
      transport: { priority: "NORMAL", requirement: "PREFERENCE", reason: "Маршрут помогает оценить ежедневное использование объекта." },
    },
    GENERAL: {
      rooms: { priority: "CRITICAL", requirement: "HARD_REQUIREMENT", reason: "Комнатность — базовая характеристика для первичного отбора квартиры." },
      areaM2: { priority: "CRITICAL", requirement: "HARD_REQUIREMENT", reason: "Метраж — базовая характеристика для сопоставления объектов." },
      layout: { priority: "HIGH", requirement: "PREFERENCE", reason: "Планировка помогает понять, как организовано пространство." },
      renovation: { priority: "NORMAL", requirement: "PREFERENCE", reason: "Состояние отделки влияет на предпочтения и возможные затраты." },
      transport: { priority: "NORMAL", requirement: "PREFERENCE", reason: "Маршрут важен для повседневной логистики, но зависит от покупателя." },
    },
  };
  const operatorPriority = new Map<string, { priority: BuyerFactVerificationQuestion["priority"]; requirement: BuyerFactVerificationQuestion["requirement"]; reason: string }>();
  const applyOperatorPriority = (
    statements: readonly string[] | undefined,
    priority: BuyerFactVerificationQuestion["priority"],
    requirement: BuyerFactVerificationQuestion["requirement"],
    reason: string,
  ): void => {
    for (const statement of statements ?? []) {
      const hint = BUYER_BRIEF_FACT_HINTS.find((entry) => entry.pattern.test(statement));
      const normalized = statement.toLocaleLowerCase("ru");
      let keys = hint?.keys ?? [];
      // Priority follows the operator's actual statement, not every loosely
      // related fact key used by the broader evidence-matching hint.
      if (/лифт/.test(normalized) && !/этаж/.test(normalized)) keys = ["elevator"];
      else if (/цен/.test(normalized) && /(?:за\s*(?:кв(?:адратн[а-яё]*)?\.?\s*)?м(?:етр)?|м²)/.test(normalized)) keys = ["pricePerM2"];
      else if (/планировк/.test(normalized)) keys = ["layout"];
      else if (/комнат/.test(normalized)) keys = ["rooms"];
      else if (/(?:площад|метраж|квадрат)/.test(normalized)) {
        keys = /кухн/.test(normalized) ? ["kitchenAreaM2", "kitchenLivingAreaM2"] : ["areaM2", "bedroomAreaM2", "bedroomOneAreaM2", "bedroomTwoAreaM2"];
      }
      for (const key of keys) {
        operatorPriority.set(key, { priority, requirement, reason });
      }
    }
  };
  // Preferences and concerns override generic segment defaults; an explicit hard
  // requirement wins if the same fact is mentioned in more than one category.
  applyOperatorPriority(buyerBrief?.preferences, "NORMAL", "PREFERENCE", "Оператор указал это как предпочтение конкретного покупателя.");
  applyOperatorPriority(buyerBrief?.concerns, "HIGH", "CONCERN", "Оператор указал это как опасение или возражение конкретного покупателя.");
  applyOperatorPriority(buyerBrief?.hardRequirements, "CRITICAL", "HARD_REQUIREMENT", "Оператор явно указал это как обязательное требование конкретного покупателя.");

  const factsByKey = new Map<string, VerifiedPropertyFact[]>();
  for (const fact of facts) {
    const rows = factsByKey.get(fact.key) ?? [];
    rows.push(fact);
    factsByKey.set(fact.key, rows);
  }
  const verificationTargetsForBuyer = [...new Set([...verificationTargets[segment], ...operatorPriority.keys()])];
  const verificationQuestions: BuyerFactVerificationQuestion[] = verificationTargetsForBuyer.flatMap((factKey) => {
    const prompt = verificationPrompts[factKey];
    if (!prompt) return [];
    const candidates = factsByKey.get(factKey) ?? [];
    if (candidates.some(isTrusted)) return [];
    const status = candidates.length ? "UNVERIFIED" as const : "MISSING" as const;
    const priorityRule = operatorPriority.get(factKey) ?? priorityRules[segment][factKey] ?? {
      priority: "NORMAL" as const,
      requirement: "OPTIONAL_SIGNAL" as const,
      reason: "Критерий добавлен из Buyer Brief; приоритет сегмента для него не задан.",
    };
    return [{
      factKey,
      buyerNeed: prompt.buyerNeed,
      question: prompt.question,
      status,
      reason: status === "MISSING"
        ? "Для этого критерия пока нет переданного факта объекта."
        : "Переданное значение не имеет достаточного подтверждения источником или проверкой.",
      priority: priorityRule?.priority ?? "NORMAL",
      requirement: priorityRule?.requirement ?? "OPTIONAL_SIGNAL",
      priorityReason: priorityRule?.reason ?? "Дополнительный критерий для уточнения покупательского сценария.",
    }];
  }).sort((a, b) => {
    const aOperatorPriority = operatorPriority.has(a.factKey) ? 0 : 1;
    const bOperatorPriority = operatorPriority.has(b.factKey) ? 0 : 1;
    if (aOperatorPriority !== bOperatorPriority) return aOperatorPriority - bOperatorPriority;
    const rank = { CRITICAL: 0, HIGH: 1, NORMAL: 2 };
    return rank[a.priority] - rank[b.priority];
  });
  const buyerBriefStatements = [
    buyerBrief?.primaryGoal,
    ...(buyerBrief?.hardRequirements ?? []),
    ...(buyerBrief?.preferences ?? []),
    ...(buyerBrief?.decisionCriteria ?? []),
    ...(buyerBrief?.concerns ?? []),
  ].filter((value): value is string => !!value?.trim());
  const buyerBriefFactKeys = new Set(buyerBriefStatements.flatMap((statement) => {
    const hint = BUYER_BRIEF_FACT_HINTS.find((entry) => entry.pattern.test(statement));
    let keys = hint?.keys ?? [];
    // Keep broad evidence hints from turning into unrelated buyer priorities.
    if (/лифт/.test(statement.toLocaleLowerCase("ru")) && !/этаж/.test(statement.toLocaleLowerCase("ru"))) keys = ["elevator"];
    else if (/цен/.test(statement.toLocaleLowerCase("ru")) && /(?:за\s*(?:кв(?:адратн[а-яё]*)?\.?\s*)?м(?:етр)?|м²)/.test(statement.toLocaleLowerCase("ru"))) keys = ["pricePerM2"];
    else if (/планировк/.test(statement.toLocaleLowerCase("ru"))) keys = ["layout"];
    else if (/комнат/.test(statement.toLocaleLowerCase("ru"))) keys = ["rooms"];
    else if (/(?:площад|метраж|квадрат)/.test(statement.toLocaleLowerCase("ru"))) {
      keys = /кухн/.test(statement.toLocaleLowerCase("ru")) ? ["kitchenAreaM2", "kitchenLivingAreaM2"] : ["areaM2", "bedroomAreaM2", "bedroomOneAreaM2", "bedroomTwoAreaM2"];
    }
    return keys;
  }));
  const relevant = facts.filter((fact) =>
    isTrusted(fact) && (
      patterns[segment].some((pattern) => pattern.test(fact.key)) ||
      buyerBriefFactKeys.has(fact.key)
    )
  );
  const expressed = relevant.filter((fact) => isVerifiedFactExpressedInText(fact, content.description));
  const relevantFactKeys = relevant.map((fact) => fact.key);
  const expressedFactKeys = expressed.map((fact) => fact.key);
  const notExpressedFactKeys = relevantFactKeys.filter((key) => !expressedFactKeys.includes(key));
  const guidance: Partial<Record<BuyerFitReport["segment"], Record<string, { buyerNeed: string; editorialDirection: string }>>> = {
    FAMILY: {
      rooms: { buyerNeed: "оценить количество отдельных комнат", editorialDirection: "Раскройте число комнат; не обещайте конкретное зонирование без подтверждённой планировки." },
      areaM2: { buyerNeed: "оценить общий масштаб квартиры", editorialDirection: "Укажите метраж и его распределение, если оно подтверждено; не подменяйте цифру словом «просторная»." },
      kitchenAreaM2: { buyerNeed: "понять размер кухонной зоны", editorialDirection: "Покажите площадь кухни; не обещайте размещение обеденной зоны без плана или фото." },
      school: { buyerNeed: "проверить доступность школы", editorialDirection: "Назовите только подтверждённую школу и проверенное расстояние/маршрут." },
      kindergarten: { buyerNeed: "проверить доступность детского сада", editorialDirection: "Назовите только подтверждённый детский сад и проверенное расстояние/маршрут." },
      park: { buyerNeed: "оценить доступность прогулочной зоны", editorialDirection: "Укажите конкретный подтверждённый парк; не называйте район зелёным без фактов." },
    },
    FIRST_HOME: {
      priceRubles: { buyerNeed: "сопоставить стоимость с бюджетом", editorialDirection: "Покажите актуальную цену и условия, если они подтверждены; не называйте предложение выгодным без сравнения." },
      renovation: { buyerNeed: "понять объём возможных вложений", editorialDirection: "Конкретно опишите подтверждённое состояние ремонта; не обещайте отсутствие затрат." },
      condition: { buyerNeed: "оценить текущее состояние квартиры", editorialDirection: "Укажите наблюдаемые особенности состояния, избегая обещаний «заезжай и живи» без проверки." },
      transport: { buyerNeed: "оценить повседневную транспортную доступность", editorialDirection: "Назовите подтверждённый маршрут или время; не делайте общих выводов о доступности." },
    },
    INVESTMENT: {
      priceRubles: { buyerNeed: "оценить входную стоимость", editorialDirection: "Укажите подтверждённую цену; не прогнозируйте доходность или рост стоимости." },
      rent: { buyerNeed: "проверить потенциальный арендный сценарий", editorialDirection: "Используйте только подтверждённые данные аренды; не обещайте спрос или доход." },
      rental: { buyerNeed: "проверить потенциальный арендный сценарий", editorialDirection: "Используйте только подтверждённые данные аренды; не обещайте спрос или доход." },
      transport: { buyerNeed: "оценить транспортную доступность для арендатора", editorialDirection: "Укажите конкретный подтверждённый маршрут; не делайте выводов о ликвидности." },
      areaM2: { buyerNeed: "сопоставить метраж с целевым сценарием", editorialDirection: "Покажите метраж; не прогнозируйте ставку аренды или окупаемость." },
    },
    PRACTICAL: {
      layout: { buyerNeed: "оценить функциональность планировки", editorialDirection: "Опишите только подтверждённую конфигурацию; не придумывайте сценарии расстановки мебели." },
      areaM2: { buyerNeed: "оценить полезный масштаб пространства", editorialDirection: "Покажите метраж и распределение при наличии подтверждения." },
      kitchenAreaM2: { buyerNeed: "оценить размер кухни", editorialDirection: "Укажите площадь кухни; не делайте выводов о вместимости мебели без плана." },
      condition: { buyerNeed: "понять объём необходимых работ", editorialDirection: "Перечислите конкретные подтверждённые особенности состояния." },
      renovation: { buyerNeed: "понять состояние отделки", editorialDirection: "Опишите конкретные подтверждённые материалы/состояние без общих оценок." },
      floor: { buyerNeed: "оценить расположение квартиры в доме", editorialDirection: "Укажите этаж и этажность вместе, если оба значения подтверждены." },
    },
    GENERAL: {
      rooms: { buyerNeed: "сопоставить комнатность со своим сценарием", editorialDirection: "Укажите число комнат; не делайте выводов о планировке без схемы." },
      areaM2: { buyerNeed: "сопоставить метраж с потребностью", editorialDirection: "Покажите точный метраж и не заменяйте его пустым эпитетом." },
      layout: { buyerNeed: "понять организацию пространства", editorialDirection: "Опишите только фактически подтверждённую планировку." },
      renovation: { buyerNeed: "оценить состояние отделки", editorialDirection: "Назовите конкретные подтверждённые особенности ремонта." },
      transport: { buyerNeed: "оценить дорогу до нужных мест", editorialDirection: "Укажите конкретный подтверждённый маршрут или расстояние." },
    },
  };
  const genericGuidance: Record<string, { buyerNeed: string; editorialDirection: string }> = {
    transport: { buyerNeed: "оценить конкретный маршрут и повседневную логистику", editorialDirection: "Укажите только подтверждённый маршрут, способ и время; не обобщайте до «удобной локации»." },
    infrastructure: { buyerNeed: "понять доступность нужной инфраструктуры", editorialDirection: "Назовите конкретный объект инфраструктуры и подтверждённую дистанцию; не обещайте удобство без маршрута." },
    balcony: { buyerNeed: "понять наличие дополнительного пространства", editorialDirection: "Уточните тип и фактическое наличие балкона; не приписывайте ему площадь или функциональность без подтверждения." },
    loggia: { buyerNeed: "понять наличие дополнительного пространства", editorialDirection: "Уточните тип и фактическое наличие лоджии; не приписывайте ей площадь или функциональность без подтверждения." },
    complex: { buyerNeed: "понять, в каком жилом комплексе находится объект", editorialDirection: "Укажите подтверждённое название ЖК без неподтверждённых обещаний о его инфраструктуре." },
    address: { buyerNeed: "определить точное местоположение", editorialDirection: "Используйте только проверенный адрес или разрешённую степень раскрытия локации." },
    district: { buyerNeed: "соотнести район с привычными маршрутами", editorialDirection: "Назовите район только при подтверждённой геопривязке; не добавляйте оценочные эпитеты." },
    city: { buyerNeed: "понять город расположения объекта", editorialDirection: "Укажите фактический город; не подменяйте его более привлекательной соседней локацией." },
    pricePerM2: { buyerNeed: "сопоставить цену квадратного метра с рынком", editorialDirection: "Покажите подтверждённую цену за м² отдельно от общей стоимости; не называйте её рыночной без сопоставимого анализа." },
    kitchenAreaM2: { buyerNeed: "оценить размер кухонной зоны", editorialDirection: "Укажите подтверждённую площадь кухни; не делайте выводов о вместимости мебели без планировки." },
    bedroomAreaM2: { buyerNeed: "оценить размер отдельной спальни", editorialDirection: "Укажите подтверждённую площадь спальни; не обещайте размещение конкретной мебели без плана." },
    priceRubles: { buyerNeed: "сопоставить стоимость с бюджетом", editorialDirection: "Покажите актуальную подтверждённую цену; не называйте её выгодной без сопоставимых предложений." },
    floor: { buyerNeed: "оценить расположение квартиры в доме", editorialDirection: "Укажите этаж вместе с этажностью дома, если оба значения подтверждены." },
    floorsTotal: { buyerNeed: "понять этажность дома", editorialDirection: "Укажите число этажей дома и не путайте его с этажом квартиры." },
    view: { buyerNeed: "оценить вид из окон", editorialDirection: "Опишите только подтверждённый вид; не называйте его панорамным без визуального подтверждения." },
    ceilingHeight: { buyerNeed: "оценить вертикальный объём помещений", editorialDirection: "Укажите точную высоту потолка с единицей измерения, если она подтверждена." },
    school: { buyerNeed: "проверить доступность школы", editorialDirection: "Назовите только подтверждённую школу и проверенное расстояние/маршрут." },
    kindergarten: { buyerNeed: "проверить доступность детского сада", editorialDirection: "Назовите только подтверждённый детский сад и проверенное расстояние/маршрут." },
    park: { buyerNeed: "оценить доступность прогулочной зоны", editorialDirection: "Укажите конкретный подтверждённый парк; не называйте район зелёным без фактов." },
    elevator: { buyerNeed: "проверить наличие лифта", editorialDirection: "Укажите только подтверждённое наличие и тип лифта; не обещайте его доступность или исправность без проверки." },
    pantry: { buyerNeed: "оценить наличие отдельного хранения", editorialDirection: "Укажите наличие кладовой только при подтверждении её типа и принадлежности объекту." },
    wardrobe: { buyerNeed: "оценить наличие места для хранения одежды", editorialDirection: "Укажите гардеробную только при подтверждении её наличия и конфигурации." },
    storage: { buyerNeed: "оценить наличие отдельного хранения", editorialDirection: "Укажите конкретный подтверждённый формат хранения, не подменяя кладовую шкафом или нишей." },
  };
  const argumentHypotheses: BuyerArgumentHypothesis[] = relevant.flatMap((fact) => {
    const hint = guidance[segment]?.[fact.key] ?? genericGuidance[fact.key];
    if (!hint) return [];
    const suggestedCopy = suggestedCopyForFact(fact);
    if (!suggestedCopy) return [];
    return [{
      factKey: fact.key,
      factValue: fact.value,
      buyerNeed: hint.buyerNeed,
      practicalValue: "Помогает покупателю проверить: " + hint.buyerNeed + ".",
      argument: "Факт «" + String(fact.value).trim() + "» отвечает на потребность: " + hint.buyerNeed + ".",
      suggestedCopy,
      editorialDirection: hint.editorialDirection,
      status: expressedFactKeys.includes(fact.key) ? "EXPRESSED" as const : "NOT_EXPRESSED" as const,
      evidenceClass: "VERIFIED_FACT_EDITORIAL_HYPOTHESIS" as const,
      effectiveness: "NOT_MEASURED" as const,
      caveat: "Не добавляйте к этой формулировке выводы, характеристики или обещания, которых нет в подтверждённом факте.",
    }];
  });
  return {
    ...(audience ? { audience } : {}),
    segment, relevantFactKeys, expressedFactKeys, notExpressedFactKeys, argumentHypotheses, verificationQuestions,
    status: relevant.length === 0 ? "NO_GROUNDED_EVIDENCE" :
      expressed.length > 0 ? "GROUNDED_ARGUMENTS_PRESENT" : "GROUNDED_FACTS_NOT_EXPRESSED",
    limitation: "Это эвристическая проверка фактов и потребностей выбранного сегмента. Вопросы проверки показывают пробелы в исходных данных, а не утверждают, что соответствующая характеристика у объекта есть; отчёт не прогнозирует конверсию.",
  };
}

const MATERIAL_DESCRIPTOR_PATTERNS = [
  /панорамн[а-яё]*\s+вид/giu,
  /балкон[а-яё]*/giu,
  /лоджи[а-яё]*/giu,
  /(?:евроремонт|косметическ[а-яё]* ремонт|дизайнерск[а-яё]* ремонт|без ремонт[а-яё]*|требует ремонт[а-яё]*)/giu,
  /метро/giu,
  /школ[а-яё]*/giu,
  /детск[а-яё]* сад/giu,
  /парк[а-яё]*/giu,
  /парковк[а-яё]*/giu,
  /потолк[а-яё]*/giu,
  /террас[а-яё]*/giu,
  /гардеробн[а-яё]*/giu,
  /кладов[а-яё]*/giu,
  /консьерж[а-яё]*/giu,
  /охран[а-яё]*/giu,
  /закрыт[а-яё]* территор[а-яё]*/giu,
  /кирпичн[а-яё]* дом/giu,
  /монолитн[а-яё]* дом/giu,
];

function analyzeFactIntegrity(content: ContentVersion, facts: readonly VerifiedPropertyFact[]): FactIntegrityReport {
  const trusted = facts.filter(isTrusted);
  const trustedByKey = new Map(trusted.map((fact) => [fact.key, fact]));
  const claims = content.claims ?? [];
  const declaredFactKeys = [...new Set(claims.map((claim) => claim.claim.split("=")[0] ?? ""))];
  const unsupportedDeclaredClaims = claims.filter((claim) => {
    const key = claim.claim.split("=")[0] ?? "";
    const fact = trustedByKey.get(key);
    return !fact || claim.claim !== key + "=" + String(fact.value).trim() || claim.provenance.source === "ai";
  }).map((claim) => claim.claim);
  const fullText = content.title + "\n" + content.description;
  const suspiciousNumericClaims = extractNumericClaims(fullText)
    .filter((claim) => !numericClaimHasMatchingFact(claim, trusted, fullText));
  const contradictoryFactClaims = trusted
    .filter((fact) => factContradictsText(fact, fullText))
    .map((fact) => fact.key + "=" + String(fact.value));
  const unverifiedDescriptorClaims = [...new Set(MATERIAL_DESCRIPTOR_PATTERNS.flatMap((pattern) =>
    [...fullText.matchAll(pattern)].map((match) => match[0].trim()),
  ))].filter((phrase) => !trusted.some((fact) => verifiedFactSupportsPhrase(fact, phrase)));
  const issues: DescriptionQualityIssue[] = [];
  for (const claim of unsupportedDeclaredClaims) {
    issues.push({
      code: "unsupported_declared_fact:" + claim,
      severity: "BLOCK",
      message: "Заявленное доказательство не совпадает с подтверждённым фактом объекта: " + claim,
    });
  }
  for (const claim of suspiciousNumericClaims) {
    issues.push({
      code: "unmatched_numeric_claim:" + claim,
      severity: "REVIEW",
      message: "Числовое утверждение требует проверки по факту того же типа: " + claim,
    });
  }
  for (const claim of contradictoryFactClaims) {
    issues.push({
      code: "contradictory_verified_fact:" + claim,
      severity: "BLOCK",
      message: "Текст прямо противоречит подтверждённому факту объекта: " + claim + ". Исправьте описание или перепроверьте исходный факт.",
    });
  }
  for (const phrase of unverifiedDescriptorClaims) {
    issues.push({
      code: "unverified_descriptor_claim:" + phrase,
      severity: "REVIEW",
      message: "Характеристика «" + phrase + "» упомянута, но не найдена среди подтверждённых фактов объекта. Проверьте её или удалите.",
    });
  }
  return {
    status: issues.some((issue) => issue.severity === "BLOCK") ? "BLOCK" : issues.length ? "REVIEW" : "PASS",
    verifiedFactKeys: trusted.map((fact) => fact.key),
    declaredFactKeys,
    unsupportedDeclaredClaims,
    suspiciousNumericClaims,
    unverifiedDescriptorClaims,
    contradictoryFactClaims,
    issues,
  };
}

function analyzeQuality(
  content: ContentVersion,
  facts: readonly VerifiedPropertyFact[],
  assets: readonly ReadyLeadMagnet[],
  semantic: SemanticAnalysis,
): DescriptionIntelligenceReport["quality"] {
  const description = content.description.trim();
  const sentences = description.split(/[.!?]+/).map((part) => part.trim()).filter(Boolean);
  const firstSentence = sentences[0] ?? "";
  const openingIsQuestion = /^[^.!?]*\?/.test(description);
  const trusted = facts.filter(isTrusted);
  const opening = firstSentence.slice(0, 220);
  const hookIsFactBased = trusted.some((fact) => isVerifiedFactExpressedInText(fact, opening));
  const hookType = !opening ? "MISSING" : hookIsFactBased ? "FACTUAL" : "GENERIC";

  const ctaSentences = extractCtaSentences(description);
  const genericCta = ctaSentences.some((sentence) => GENERIC_CTA_PATTERNS.some((pattern) => pattern.test(sentence)));
  const ctaActionCount = countPrimaryCtaActions(ctaSentences.join(" "));
  const ctaPresent = ctaSentences.length > 0;
  const ctaIsFinal = ctaPresent && CTA_SENTENCE_PATTERNS.some((pattern) => pattern.test(sentences.at(-1) ?? ""));
  const ctaExamples = ctaSentences.map((sentence) => sentence.slice(0, 180));
  const detectedLeadMagnetKinds = LEAD_MAGNET_OFFERS
    .filter((item) => item.pattern.test(description) || item.reverse.test(description))
    .map((item) => item.kind);
  // A floor-plan reference inside the contents of a requested presentation is
  // a component of that presentation, not a second independently promised asset.
  const presentationContainsFloorPlan = detectedLeadMagnetKinds.includes("PRESENTATION") &&
    /презентац[а-яё]*[^.!?\n]{0,100}(?:планировк[а-яё]*|схем[а-яё]* квартиры)/i.test(description);
  const ctaText = ctaSentences.join(" ");
  const normalizeOfferText = (value: string): string =>
    value.toLocaleLowerCase("ru").replace(/[«»„“"'.,:;!?()—–-]/gu, " ").replace(/\s+/gu, " ").trim();
  const ctaNormalized = normalizeOfferText(ctaText);
  const selectedOfferTitlePresent = assets.some((asset) =>
    normalizeOfferText(asset.title).length >= 3 && ctaNormalized.includes(normalizeOfferText(asset.title)));
  const selectedOfferValuePresent = assets.some((asset) =>
    normalizeOfferText(asset.title).length >= 3 &&
    ctaNormalized.includes(normalizeOfferText(asset.title)) &&
    normalizeOfferText(asset.deliverableSummary ?? "").length >= 8 &&
    ctaNormalized.includes(normalizeOfferText(asset.deliverableSummary ?? "")));
  const ownerSelectedOfferKinds = assets
    .filter((asset) => normalizeOfferText(asset.title).length >= 3 && ctaNormalized.includes(normalizeOfferText(asset.title)))
    .map((asset) => asset.kind);
  const proposedLeadMagnetKinds = ownerSelectedOfferKinds.length
    ? [...new Set(ownerSelectedOfferKinds)]
    : [...new Set(detectedLeadMagnetKinds.filter((kind) => !(kind === "FLOOR_PLAN" && presentationContainsFloorPlan)))];
  const readyAssets = assets.filter((asset) => isOperationallyReadyLeadMagnet(asset));
  // The passport adapter supplies at most one owner-selected offer. Its exact
  // title must appear in the copy; a different material of the same kind is
  // not an acceptable substitute.
  const selectedOfferNotNamed = assets.length > 0 && !selectedOfferTitlePresent;
  const selectedOfferValueNotDescribed = selectedOfferTitlePresent && !selectedOfferValuePresent;
  const leadMagnetIssues = [
    ...proposedLeadMagnetKinds
      .filter((kind) => !readyAssets.some((asset) => asset.kind === kind))
      .map((kind) => "В тексте обещан материал типа " + kind + ", но нет подтверждённого готового и доступного файла из текущего паспорта."),
    ...(selectedOfferNotNamed ? ["Выбранное владельцем предложение не названо в тексте объявления. Используйте точное название выбранного материала, не подменяя его другим типом предложения."] : []),
    ...(selectedOfferValueNotDescribed ? ["В CTA назван выбранный материал, но не объяснена его настроенная польза для покупателя."] : []),
  ];

  const words = description.match(/[\p{L}\p{N}]+/gu) ?? [];
  const sentenceWordCounts = sentences.map((sentence) => sentence.match(/[\p{L}\p{N}]+/gu)?.length ?? 0);
  const paragraphs = description.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  const longSentenceCount = sentenceWordCounts.filter((count) => count > 32).length;
  const longParagraphCount = paragraphs.filter((paragraph) => (paragraph.match(/[\p{L}\p{N}]+/gu)?.length ?? 0) > 85).length;
  const averageSentenceWords = sentenceWordCounts.length
    ? Math.round(sentenceWordCounts.reduce((sum, count) => sum + count, 0) / sentenceWordCounts.length * 10) / 10
    : 0;
  const issues: DescriptionQualityIssue[] = [];
  if (hookType === "MISSING") {
    issues.push({ code: "hook_missing", severity: "REVIEW", message: "Нет осмысленного первого предложения, которое объясняет, почему покупателю стоит читать дальше." });
  } else if (hookType === "GENERIC") {
    issues.push({ code: "hook_not_grounded", severity: "REVIEW", message: "Начало не содержит конкретного подтверждённого преимущества. Общая рекламная фраза не считается Hook." });
  }
  if (openingIsQuestion) {
    issues.push({ code: "hook_rhetorical_question", severity: "REVIEW", message: "Первое предложение построено как риторический вопрос. Замените вопрос прямым утверждением о подтверждённом факте и его значении для покупателя." });
  }
  if (!ctaPresent) {
    issues.push({ code: "cta_missing", severity: "REVIEW", message: "В продающем объявлении обязателен один конкретный CTA с предложением владельца, выбранным для этого объекта." });
  } else {
    if (ctaSentences.length > 1 || ctaActionCount > 1) {
      issues.push({ code: "multiple_cta", severity: "REVIEW", message: "Оставьте один основной призыв к действию вместо нескольких конкурирующих просьб." });
    }
    if (!ctaIsFinal) {
      issues.push({ code: "cta_not_final", severity: "REVIEW", message: "Перенесите основной призыв к действию в завершение описания." });
    }
    if (genericCta) {
      issues.push({ code: "cta_generic", severity: "REVIEW", message: "Призыв формально присутствует, но не называет полезный следующий шаг. Замените его конкретным вопросом или действием по задаче покупателя." });
    }
  }
  for (const message of leadMagnetIssues) {
    issues.push({ code: "lead_magnet_unavailable", severity: "REVIEW", message });
  }
  const repeatedGroundedTerms = [...new Set(semantic.terms
    .filter((term) => term.status === "GROUNDED")
    .map((term) => term.term.trim())
    .filter((term) => term.length >= 5))]
    .map((term) => ({ term, count: description.toLocaleLowerCase("ru").split(term.toLocaleLowerCase("ru")).length - 1 }))
    .filter((item) => item.count >= 4);
  if (repeatedGroundedTerms.length > 0) {
    issues.push({
      code: "semantic_stuffing",
      severity: "REVIEW",
      message: "Подтверждённые поисковые формулировки повторяются неестественно часто: " +
        repeatedGroundedTerms.map((item) => "«" + item.term + "» (" + item.count + " раз)").join(", ") +
        ". Оставьте формулировки только там, где они помогают покупателю понять объект.",
    });
  }
  if (FILLER.test(description)) {
    issues.push({ code: "filler_language", severity: "REVIEW", message: "Есть канцелярские или пустые рекламные обороты. Замените их конкретной информацией." });
  }
  const adjectives = description.match(EMPTY_ADJECTIVES) ?? [];
  if (adjectives.length >= 3) {
    issues.push({ code: "empty_adjective_density", severity: "REVIEW", message: "Много оценочных прилагательных без доказательств. Покажите преимущества через факты." });
  }
  // Average sentence length is descriptive metadata, not a writing target.
  // Flag only unusually long sentences for a clarity check; never reward
  // shortening that removes a buyer-relevant layer or material fact.
  if (longSentenceCount > 0) {
    issues.push({ code: "long_sentences", severity: "REVIEW", message: "Есть очень длинные предложения; проверьте ясность, но не удаляйте важные факты и сценарии покупателя ради сокращения." });
  }
  if (longParagraphCount > 0) {
    issues.push({ code: "long_paragraphs", severity: "REVIEW", message: "Есть длинные абзацы, которые тяжело читать с телефона." });
  }
  if (words.length > 0 && (description.match(/!/g) ?? []).length >= 3) {
    issues.push({ code: "excessive_exclamations", severity: "REVIEW", message: "Много восклицательных знаков; текст может выглядеть как рекламный шум." });
  }
  return {
    dimensions: [],
    issues,
    hook: { present: hookType !== "MISSING", type: hookType, opening },
    cta: { present: ctaPresent, count: Math.max(ctaSentences.length, ctaActionCount), isFinal: ctaIsFinal, examples: ctaExamples },
    leadMagnet: { proposed: proposedLeadMagnetKinds.length > 0, readyAssetCount: readyAssets.length, issues: leadMagnetIssues },
    readability: { sentenceCount: sentences.length, averageSentenceWords, longSentenceCount, longParagraphCount },
  };
}

function buildQualityDimensions(
  semantic: SemanticAnalysis,
  buyerFit: BuyerFitReport,
  quality: DescriptionIntelligenceReport["quality"],
  factIntegrity: FactIntegrityReport,
): DescriptionQualityDimension[] {
  const factStatus: DescriptionQualityDimensionStatus =
    factIntegrity.status === "BLOCK" ? "BLOCKED" :
    factIntegrity.status === "REVIEW" ? "NEEDS_WORK" :
    factIntegrity.verifiedFactKeys.length === 0 ? "NOT_ENOUGH_DATA" : "GOOD";
  const hasHighPriorityEvidenceGaps = buyerFit.verificationQuestions.some((question) =>
    question.priority === "CRITICAL" || question.priority === "HIGH");
  const buyerStatus: DescriptionQualityDimensionStatus =
    buyerFit.status === "NOT_SET" || buyerFit.status === "NO_GROUNDED_EVIDENCE" ? "NOT_ENOUGH_DATA" :
    buyerFit.notExpressedFactKeys.length > 0 || hasHighPriorityEvidenceGaps ? "NEEDS_WORK" : "GOOD";
  const hookStatus: DescriptionQualityDimensionStatus =
    quality.issues.some((issue) => issue.code === "hook_rhetorical_question") ? "NEEDS_WORK" :
    quality.hook.type === "MISSING" ? "NEEDS_WORK" :
    quality.hook.type === "GENERIC" && factIntegrity.verifiedFactKeys.length === 0 ? "NOT_ENOUGH_DATA" :
    quality.hook.type === "GENERIC" ? "NEEDS_WORK" : "GOOD";
  const argumentStatus: DescriptionQualityDimensionStatus =
    buyerFit.status === "NOT_SET" || buyerFit.argumentHypotheses.length === 0 ? "NOT_ENOUGH_DATA" :
    buyerFit.notExpressedFactKeys.length > 0 ? "NEEDS_WORK" : "GOOD";
  const groundedTerms = semantic.terms.filter((term) => term.status === "GROUNDED");
  const semanticStatus: DescriptionQualityDimensionStatus =
    semantic.terms.length === 0 ? "NOT_ENOUGH_DATA" :
    semantic.unsupportedTerms.length > 0 || semantic.missingGroundedTerms.length > 0 ||
      quality.issues.some((issue) => issue.code === "semantic_stuffing") ? "NEEDS_WORK" :
    groundedTerms.length > 0 ? "GOOD" : "NOT_ENOUGH_DATA";
  const readabilityStatus: DescriptionQualityDimensionStatus =
    quality.readability.sentenceCount === 0 ? "NOT_ENOUGH_DATA" :
    quality.readability.longSentenceCount > 0 || quality.readability.longParagraphCount > 0 ? "NEEDS_WORK" : "GOOD";
  const ctaGeneric = quality.issues.some((issue) => issue.code === "cta_generic");
  const ctaStatus: DescriptionQualityDimensionStatus =
    !quality.cta.present || !quality.cta.isFinal || quality.cta.count > 1 || ctaGeneric ? "NEEDS_WORK" : "GOOD";
  return [
    {
      key: "FACTUAL_SUPPORT", label: "Фактическая достоверность", status: factStatus,
      explanation: factIntegrity.status === "PASS"
        ? factIntegrity.verifiedFactKeys.length === 0
          ? "Нет подтверждённых фактов, поэтому достоверность текста пока нельзя содержательно оценить."
          : "Обнаруженные числовые и материальные утверждения согласуются с доступными подтверждёнными фактами."
        : factIntegrity.issues.map((issue) => issue.message).join(" "),
      recommendation: factIntegrity.status === "PASS" && factIntegrity.verifiedFactKeys.length > 0
        ? "Сохраняйте привязку каждого существенного утверждения к источнику или подтверждённому факту."
        : "Проверьте перечисленные утверждения по паспорту и доказательствам; противоречия и неподтверждённые заявления исправьте до выбора текста.",
      evidence: [
        ...factIntegrity.issues.map((issue) => issue.code),
        ...factIntegrity.verifiedFactKeys.map((key) => "fact:" + key),
        ...factIntegrity.unsupportedDeclaredClaims.map((claim) => "unsupported:" + claim),
        ...factIntegrity.contradictoryFactClaims.map((claim) => "contradiction:" + claim),
      ],
    },
    {
      key: "BUYER_RELEVANCE", label: "Релевантность покупателю", status: buyerStatus,
      explanation: buyerFit.status === "NOT_SET" ? "Целевая аудитория не задана." :
        buyerFit.status === "NO_GROUNDED_EVIDENCE" ? "Для выбранного сегмента пока нет достаточных подтверждённых фактов." :
        buyerFit.notExpressedFactKeys.length ? "Есть подтверждённые характеристики, важные для выбранного сегмента, которые пока не раскрыты." :
        hasHighPriorityEvidenceGaps ? "Для выбранного сценария не хватает подтверждения одного или нескольких критически важных критериев покупателя." :
        "В тексте раскрыты доступные подтверждённые характеристики выбранного сегмента.",
      recommendation: buyerStatus === "NOT_ENOUGH_DATA" ? "Укажите целевой сегмент и подтвердите релевантные характеристики объекта." :
        buyerStatus === "NEEDS_WORK" ? "Раскройте релевантные подтверждённые факты и запросите недостающие доказательства по критическим критериям покупателя." :
        "Проверьте, что акценты соответствуют реальным потребностям целевого сегмента.",
      evidence: [
        ...buyerFit.relevantFactKeys,
        ...buyerFit.expressedFactKeys.map((key) => "expressed:" + key),
        ...buyerFit.verificationQuestions.filter((question) => question.priority === "CRITICAL" || question.priority === "HIGH")
          .map((question) => "evidence-gap:" + question.factKey + ":" + question.status),
      ],
    },
    {
      key: "HOOK_SPECIFICITY", label: "Конкретность первого предложения", status: hookStatus,
      explanation: quality.issues.some((issue) => issue.code === "hook_rhetorical_question") ? "Первое предложение оформлено как риторический вопрос, а не как прямой аргумент." :
        quality.hook.type === "FACTUAL" ? "Начало опирается на подтверждённую характеристику объекта." :
        quality.hook.type === "GENERIC" && factIntegrity.verifiedFactKeys.length === 0 ? "Нет подтверждённых фактов, чтобы определить, может ли начало опираться на реальное преимущество объекта." :
        quality.hook.type === "GENERIC" ? "Начало выглядит общим или оценочным и не опирается на конкретный подтверждённый факт." :
        "В описании нет содержательного первого предложения.",
      recommendation: quality.issues.some((issue) => issue.code === "hook_rhetorical_question")
        ? "Уберите риторический вопрос. Сразу назовите подтверждённое отличие квартиры и объясните его практическое значение."
        : hookStatus === "GOOD" ? "Оставьте факт в начале и не усиливайте его неподтверждёнными обещаниями." :
        "Начните с конкретной характеристики, которая важна покупателю и подтверждена в паспорте.",
      evidence: [quality.hook.type, quality.hook.opening].filter(Boolean),
    },
    {
      key: "ARGUMENT_CHAIN", label: "Связка «факт → потребность → ценность»", status: argumentStatus,
      explanation: argumentStatus === "NOT_ENOUGH_DATA" ? "Недостаточно данных: задайте аудиторию и подтвердите факты, чтобы оценить аргументы." :
        buyerFit.notExpressedFactKeys.length ? "Не все доступные факты, релевантные сегменту, превращены в понятные аргументы." :
        "Для доступных фактов сформированы редакционные гипотезы связи с потребностями сегмента.",
      recommendation: argumentStatus === "NEEDS_WORK"
        ? "Для каждого выбранного факта объясните, какую задачу покупателя он помогает проверить; не выдавайте гипотезу за измеренный эффект."
        : "Сохраняйте различие между подтверждённым фактом и редакционной гипотезой.",
      evidence: buyerFit.argumentHypotheses.map((item) => item.factKey + ":" + item.status),
    },
    {
      key: "SEMANTIC_COVERAGE", label: "Семантическое покрытие", status: semanticStatus,
      explanation: semantic.terms.length === 0 ? "Нет поискового намерения или семантических данных для оценки." :
        semantic.unsupportedTerms.length ? "Есть поисковые или конкурентные формулировки, не подтверждённые фактами объекта." :
        semantic.missingGroundedTerms.length ? "Часть подтверждённых характеристик не раскрыта в тексте; проверьте, какие из них важны покупателю." :
        groundedTerms.length ? "Покрытие оценивается по подтверждённым терминам; частотность конкурентов не считается эффективностью." :
        "Пока нет достаточных подтверждённых терминов для содержательной оценки.",
      recommendation: semantic.unsupportedTerms.length
        ? "Удалите неподтверждённые формулировки или подтвердите их источником; не добавляйте ключевые слова ради плотности."
        : semantic.missingGroundedTerms.length
          ? "Выберите недостающие подтверждённые характеристики, действительно важные покупателю, и добавьте их естественно."
          : "Раскрывайте релевантные поисковые формулировки естественно и только в пределах подтверждённых характеристик.",
      evidence: [
        ...groundedTerms.map((term) => "grounded:" + term.term),
        ...semantic.missingGroundedTerms.map((term) => "missing:" + term),
        ...semantic.unsupportedTerms.map((term) => "unsupported:" + term),
      ],
    },
    {
      key: "READABILITY", label: "Читаемость и структура", status: readabilityStatus,
      explanation: quality.readability.sentenceCount === 0 ? "Описание пустое или не содержит распознаваемых предложений." :
        "Предложений: " + quality.readability.sentenceCount + "; средняя длина: " + quality.readability.averageSentenceWords +
        " слов; длинных предложений: " + quality.readability.longSentenceCount +
        "; длинных абзацев: " + quality.readability.longParagraphCount + ".",
      recommendation: readabilityStatus === "NEEDS_WORK"
        ? "Разбейте длинные предложения и абзацы; выделите отдельные мысли, чтобы текст было удобно читать с телефона."
        : "Сохраняйте короткие смысловые блоки и проверяйте естественность текста вслух.",
      evidence: ["sentences:" + quality.readability.sentenceCount, "longSentences:" + quality.readability.longSentenceCount, "longParagraphs:" + quality.readability.longParagraphCount],
    },
    {
      key: "CTA", label: "Призыв к действию", status: ctaStatus,
      explanation: !quality.cta.present ? "В продающем объявлении отсутствует CTA с предложением владельца, выбранным для этого объекта." :
        !quality.cta.isFinal ? "Призыв найден, но не завершает описание." :
        quality.cta.count > 1 ? "Обнаружено несколько конкурирующих призывов." :
        ctaGeneric ? "Призыв есть, но сформулирован слишком общо и не предлагает полезного следующего шага." :
        "Найден один конкретный призыв в конце описания.",
      recommendation: !quality.cta.present ? "Добавьте в конец объявления один конкретный призыв написать в чат Avito и получить выбранный владельцем материал из паспорта. Не подменяйте его презентацией или другой услугой." :
        ctaStatus === "GOOD" ? "Оставьте один конкретный и выполнимый следующий шаг." :
        "Замените общий призыв конкретным действием или вопросом, связанным с целью либо подтверждённым опасением покупателя.",
      evidence: quality.cta.examples,
    },
  ];
}

export function analyzeDescriptionIntelligence(input: {
  content: ContentVersion;
  facts: readonly VerifiedPropertyFact[];
  searchIntent?: string;
  competitorPhrases?: readonly CompetitorPhraseObservation[];
  leadMagnetAssets?: readonly ReadyLeadMagnet[];
  buyerBrief?: BuyerBriefInput;
  /** Values already rendered in the listing's structured characteristics section. */
  displayedCharacteristics?: readonly string[];
}): DescriptionIntelligenceReport {
  const semantic = analyzeSemanticCoverage({
    description: input.content.description,
    facts: input.facts,
    ...(input.searchIntent ? { searchIntent: input.searchIntent } : {}),
    ...(input.competitorPhrases ? { competitorPhrases: input.competitorPhrases } : {}),
  });
  const quality = analyzeQuality(input.content, input.facts, input.leadMagnetAssets ?? [], semantic);
  const buyerFit = analyzeBuyerFit(input.content, input.facts, input.buyerBrief);
  const buyerBrief = analyzeBuyerBrief(input.buyerBrief, input.facts);
  const factIntegrity = analyzeFactIntegrity(input.content, input.facts);
  const baseValidation = validateContent(input.content, input.facts);
  const characteristicsOverlap = analyzeCharacteristicsOverlap(
    input.content.description,
    input.displayedCharacteristics,
  );
  if (characteristicsOverlap.status === "REVIEW") {
    quality.issues.push({
      code: "characteristics_description_overlap",
      severity: "REVIEW",
      message: "Описание повторяет сведения из блока характеристик: " +
        characteristicsOverlap.repeatedCharacteristics.join("; ") +
        ". Удалите повтор или добавьте самостоятельную практическую ценность, не переписывая характеристику.",
    });
  }
  if (semantic.unsupportedTerms.length) {
    quality.issues.push({
      code: "unsupported_semantic_terms",
      severity: "REVIEW",
      message: "В описание попали поисковые или конкурентные формулировки, которые не подтверждены фактами объекта: " + semantic.unsupportedTerms.join(", "),
    });
  }
  const issues = [...quality.issues, ...factIntegrity.issues];
  quality.dimensions = buildQualityDimensions(semantic, buyerFit, quality, factIntegrity);
  const verdict = baseValidation.status === "BLOCKED" || factIntegrity.status === "BLOCK" || issues.some((issue) => issue.severity === "BLOCK")
    ? "BLOCK"
    : baseValidation.status === "REVIEW" || factIntegrity.status === "REVIEW" || issues.some((issue) => issue.severity === "REVIEW")
      ? "REVIEW" : "PASS";
  return {
    semantic,
    buyerFit,
    buyerBrief,
    quality,
    factIntegrity,
    characteristicsOverlap,
    verdict,
    qualityDisclaimer: "Диагностические статусы помогают улучшить текст и не прогнозируют CTR, обращения, ранжирование, продажи или ROMI. Эффективность устанавливается только на собственных сопоставимых данных и контролируемых экспериментах.",
  };
}
