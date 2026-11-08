import type { ContentVersion } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import { validateContent } from "./content-validator.js";
import {
  analyzeSemanticCoverage,
  isVerifiedFactExpressedInText,
  type CompetitorPhraseObservation,
  type SemanticAnalysis,
} from "./semantic-intelligence.js";

export interface ReadyLeadMagnet {
  kind: "PRESENTATION" | "VIDEO" | "FLOOR_PLAN" | "NEIGHBORHOOD_GUIDE" | "OTHER";
  title: string;
  ready: boolean;
  approved: boolean;
  deliverable: boolean;
}
export interface DescriptionQualityIssue {
  code: string;
  severity: "INFO" | "REVIEW" | "BLOCK";
  message: string;
}
export interface FactIntegrityReport {
  status: "PASS" | "REVIEW" | "BLOCK";
  verifiedFactKeys: string[];
  declaredFactKeys: string[];
  unsupportedDeclaredClaims: string[];
  suspiciousNumericClaims: string[];
  issues: DescriptionQualityIssue[];
}
export interface BuyerFitReport {
  audience?: string;
  segment: "FAMILY" | "FIRST_HOME" | "INVESTMENT" | "PRACTICAL" | "GENERAL";
  relevantFactKeys: string[];
  expressedFactKeys: string[];
  notExpressedFactKeys: string[];
  status: "NOT_SET" | "NO_GROUNDED_EVIDENCE" | "GROUNDED_ARGUMENTS_PRESENT" | "GROUNDED_FACTS_NOT_EXPRESSED";
  limitation: string;
}
export interface DescriptionIntelligenceReport {
  semantic: SemanticAnalysis;
  buyerFit: BuyerFitReport;
  quality: {
    score: number;
    issues: DescriptionQualityIssue[];
    hook: { present: boolean; type: "FACTUAL" | "GENERIC" | "MISSING"; opening: string };
    cta: { present: boolean; count: number; isFinal: boolean; examples: string[] };
    leadMagnet: { proposed: boolean; readyAssetCount: number; issues: string[] };
    readability: { sentenceCount: number; averageSentenceWords: number; longSentenceCount: number; longParagraphCount: number };
  };
  factIntegrity: FactIntegrityReport;
  verdict: "PASS" | "REVIEW" | "BLOCK";
  scoreDisclaimer: string;
}

const CTA_SENTENCE_PATTERNS = [
  /\bнапиш\w*\b/i, /\bпозвон\w*\b/i, /\bсвяж\w*\b/i,
  /\bзада\w*\s+вопрос/i, /\bзапиш\w*\b/i,
  /\bдоговор\w*\s+(?:о|на)\s+просмотр/i,
  /\bприходите\s+на\s+просмотр/i,
  /\bполуч\w*\b[^.!?\n]{0,60}(?:презентац|видеообзор|планировк)/i,
  /\bуточн\w*\b/i, /\bспрос\w*\b/i,
];
const CTA_ACTIONS = /\b(?:напиш\w*|позвон\w*|свяж\w*|зада\w*|запиш\w*|приходите|получ\w*|уточн\w*|спрос\w*)\b/gi;
const LEAD_MAGNET_OFFERS = [
  {
    kind: "PRESENTATION",
    pattern: /\b(?:пришл\w*|отправл\w*|вышл\w*|подготовил\w*|получите|запросите)\b[^.!?\n]{0,80}\bпрезентац\w*/i,
    reverse: /\bпрезентац\w*[^.!?\n]{0,60}\b(?:пришл\w*|отправл\w*|вышл\w*|готов\w*|доступн\w*)/i,
  },
  {
    kind: "VIDEO",
    pattern: /\b(?:пришл\w*|отправл\w*|вышл\w*|подготовил\w*|получите|запросите)\b[^.!?\n]{0,80}\bвидео(?:обзор|тур|ролик)?/i,
    reverse: /\bвидео(?:обзор|тур|ролик)?[^.!?\n]{0,60}\b(?:пришл\w*|отправл\w*|вышл\w*|готов\w*|доступн\w*)/i,
  },
  {
    kind: "FLOOR_PLAN",
    pattern: /\b(?:пришл\w*|отправл\w*|вышл\w*|подготовил\w*|получите|запросите)\b[^.!?\n]{0,80}\b(?:планировк\w*|схем\w* квартиры)/i,
    reverse: /\b(?:планировк\w*|схем\w* квартиры)[^.!?\n]{0,60}\b(?:пришл\w*|отправл\w*|вышл\w*|готов\w*|доступн\w*)/i,
  },
  {
    kind: "NEIGHBORHOOD_GUIDE",
    pattern: /\b(?:пришл\w*|отправл\w*|вышл\w*|подготовил\w*|получите|запросите)\b[^.!?\n]{0,80}\b(?:гид\w* по району|инфраструктурн\w* гайд)/i,
    reverse: /\b(?:гид\w* по району|инфраструктурн\w* гайд)[^.!?\n]{0,60}\b(?:пришл\w*|отправл\w*|вышл\w*|готов\w*|доступн\w*)/i,
  },
] as const;
const FILLER = /\b(в настоящее время|на сегодняшний день|данный объект|имеется возможность|осуществляется продажа|представляем вашему вниманию|не упустите свой шанс|успейте приобрести|лучшее предложение)\b/i;
const EMPTY_ADJECTIVES = /\b(уютн\w*|шикарн\w*|идеальн\w*|уникальн\w*|прекрасн\w*|невероятн\w*|роскошн\w*|лучш\w*|выгодн\w*)\b/gi;

function isTrusted(fact: VerifiedPropertyFact): boolean {
  return fact.provenance.source !== "ai" &&
    (fact.provenance.source !== "derived" || !!fact.provenance.verifiedAt);
}
function normalizeNumber(value: string): string {
  return value.replace(/[\s\u00a0]/g, "").replace(",", ".");
}
function extractNumericClaims(text: string): string[] {
  return [...text.matchAll(/\b(?:\d{1,3}(?:[ \u00a0]\d{3})+|\d+)(?:[.,]\d+)?\s*(?:м²|м2|кв\.?\s*м|этаж(?:е|а|ей)?|минут\w*|км|лет|руб\w*|%)/gi)]
    .map((match) => match[0].trim());
}
function numericClaimHasMatchingFact(claim: string, facts: readonly VerifiedPropertyFact[]): boolean {
  const number = claim.match(/\d[\d \u00a0]*(?:[.,]\d+)?/)?.[0];
  if (!number) return false;
  const normalized = normalizeNumber(number);
  const lower = claim.toLocaleLowerCase("ru");
  let eligible: VerifiedPropertyFact[];
  if (/(?:м²|м2|кв\.?\s*м)/i.test(lower)) {
    eligible = facts.filter((fact) => ["areaM2", "kitchenAreaM2", "layout"].includes(fact.key));
  } else if (/этаж/i.test(lower)) {
    eligible = facts.filter((fact) => ["floor", "floorsTotal"].includes(fact.key));
  } else if (/(?:минут|км)/i.test(lower)) {
    eligible = facts.filter((fact) => /transport|distance|metro|walk/i.test(fact.key));
  } else if (/руб/i.test(lower)) {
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

function analyzeBuyerFit(content: ContentVersion, facts: readonly VerifiedPropertyFact[]): BuyerFitReport {
  const audience = content.audience?.trim();
  if (!audience) {
    return {
      segment: "GENERAL", relevantFactKeys: [], expressedFactKeys: [], notExpressedFactKeys: [],
      status: "NOT_SET",
      limitation: "Целевая аудитория не задана; сегментная релевантность не оценивалась.",
    };
  }
  const normalized = audience.toLocaleLowerCase("ru");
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
  const relevant = facts.filter((fact) => isTrusted(fact) && patterns[segment].some((pattern) => pattern.test(fact.key)));
  const expressed = relevant.filter((fact) => isVerifiedFactExpressedInText(fact, content.description));
  const relevantFactKeys = relevant.map((fact) => fact.key);
  const expressedFactKeys = expressed.map((fact) => fact.key);
  const notExpressedFactKeys = relevantFactKeys.filter((key) => !expressedFactKeys.includes(key));
  return {
    audience, segment, relevantFactKeys, expressedFactKeys, notExpressedFactKeys,
    status: relevant.length === 0 ? "NO_GROUNDED_EVIDENCE" :
      expressed.length > 0 ? "GROUNDED_ARGUMENTS_PRESENT" : "GROUNDED_FACTS_NOT_EXPRESSED",
    limitation: "Это эвристическая проверка наличия подтверждённых аргументов для выбранного сегмента, а не доказательство пригодности квартиры покупателю или прогноза конверсии.",
  };
}

function analyzeFactIntegrity(content: ContentVersion, facts: readonly VerifiedPropertyFact[]): FactIntegrityReport {
  const trusted = facts.filter(isTrusted);
  const trustedByKey = new Map(trusted.map((fact) => [fact.key, fact]));
  const declaredFactKeys = [...new Set(content.claims.map((claim) => claim.claim.split("=")[0] ?? ""))];
  const unsupportedDeclaredClaims = content.claims.filter((claim) => {
    const key = claim.claim.split("=")[0] ?? "";
    const fact = trustedByKey.get(key);
    return !fact || claim.claim !== key + "=" + String(fact.value).trim() || claim.provenance.source === "ai";
  }).map((claim) => claim.claim);
  const fullText = content.title + "\n" + content.description;
  const suspiciousNumericClaims = extractNumericClaims(fullText)
    .filter((claim) => !numericClaimHasMatchingFact(claim, trusted));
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
  return {
    status: issues.some((issue) => issue.severity === "BLOCK") ? "BLOCK" : issues.length ? "REVIEW" : "PASS",
    verifiedFactKeys: trusted.map((fact) => fact.key),
    declaredFactKeys,
    unsupportedDeclaredClaims,
    suspiciousNumericClaims,
    issues,
  };
}

function analyzeQuality(
  content: ContentVersion,
  facts: readonly VerifiedPropertyFact[],
  assets: readonly ReadyLeadMagnet[],
): DescriptionIntelligenceReport["quality"] {
  const description = content.description.trim();
  const sentences = description.split(/[.!?]+/).map((part) => part.trim()).filter(Boolean);
  const firstSentence = sentences[0] ?? "";
  const trusted = facts.filter(isTrusted);
  const opening = firstSentence.slice(0, 220);
  const hookIsFactBased = trusted.some((fact) => isVerifiedFactExpressedInText(fact, opening));
  const hookType = !opening ? "MISSING" : hookIsFactBased ? "FACTUAL" : "GENERIC";

  const ctaSentences = sentences.filter((sentence) => CTA_SENTENCE_PATTERNS.some((pattern) => pattern.test(sentence)));
  const ctaActions = [...description.matchAll(CTA_ACTIONS)].map((match) => match[0]);
  const ctaPresent = ctaSentences.length > 0;
  const ctaIsFinal = ctaPresent && CTA_SENTENCE_PATTERNS.some((pattern) => pattern.test(sentences.at(-1) ?? ""));
  const ctaExamples = ctaSentences.map((sentence) => sentence.slice(0, 180));
  const proposedLeadMagnetKinds = LEAD_MAGNET_OFFERS
    .filter((item) => item.pattern.test(description) || item.reverse.test(description))
    .map((item) => item.kind);
  const readyAssets = assets.filter((asset) => asset.ready && asset.approved && asset.deliverable);
  const leadMagnetIssues = proposedLeadMagnetKinds
    .filter((kind) => !readyAssets.some((asset) => asset.kind === kind))
    .map((kind) => "В тексте обещан материал типа " + kind + ", но нет подтверждённого готового и доступного файла.");

  const words = description.match(/[\p{L}\p{N}]+/gu) ?? [];
  const sentenceWordCounts = sentences.map((sentence) => sentence.match(/[\p{L}\p{N}]+/gu)?.length ?? 0);
  const paragraphs = description.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  const longSentenceCount = sentenceWordCounts.filter((count) => count > 28).length;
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
  if (!ctaPresent) {
    issues.push({ code: "cta_missing", severity: "REVIEW", message: "Добавьте один понятный следующий шаг: задать вопрос, запросить готовый материал или договориться о просмотре." });
  } else {
    if (ctaSentences.length > 1 || ctaActions.length > 1) {
      issues.push({ code: "multiple_cta", severity: "REVIEW", message: "Оставьте один основной призыв к действию вместо нескольких конкурирующих просьб." });
    }
    if (!ctaIsFinal) {
      issues.push({ code: "cta_not_final", severity: "REVIEW", message: "Перенесите основной призыв к действию в завершение описания." });
    }
  }
  for (const message of leadMagnetIssues) {
    issues.push({ code: "lead_magnet_unavailable", severity: "BLOCK", message });
  }
  if (FILLER.test(description)) {
    issues.push({ code: "filler_language", severity: "REVIEW", message: "Есть канцелярские или пустые рекламные обороты. Замените их конкретной информацией." });
  }
  const adjectives = description.match(EMPTY_ADJECTIVES) ?? [];
  if (adjectives.length >= 3) {
    issues.push({ code: "empty_adjective_density", severity: "REVIEW", message: "Много оценочных прилагательных без доказательств. Покажите преимущества через факты." });
  }
  if (longSentenceCount > 0) {
    issues.push({ code: "long_sentences", severity: "REVIEW", message: "Есть слишком длинные предложения; проверьте, можно ли разбить их без потери смысла." });
  }
  if (longParagraphCount > 0) {
    issues.push({ code: "long_paragraphs", severity: "REVIEW", message: "Есть длинные абзацы, которые тяжело читать с телефона." });
  }
  if (words.length > 0 && (description.match(/!/g) ?? []).length >= 3) {
    issues.push({ code: "excessive_exclamations", severity: "REVIEW", message: "Много восклицательных знаков; текст может выглядеть как рекламный шум." });
  }
  const deductions = issues.reduce((sum, issue) => sum + (issue.severity === "BLOCK" ? 35 : issue.severity === "REVIEW" ? 8 : 0), 0);
  return {
    score: Math.max(0, 100 - deductions),
    issues,
    hook: { present: hookType !== "MISSING", type: hookType, opening },
    cta: { present: ctaPresent, count: Math.max(ctaSentences.length, ctaActions.length), isFinal: ctaIsFinal, examples: ctaExamples },
    leadMagnet: { proposed: proposedLeadMagnetKinds.length > 0, readyAssetCount: readyAssets.length, issues: leadMagnetIssues },
    readability: { sentenceCount: sentences.length, averageSentenceWords, longSentenceCount, longParagraphCount },
  };
}

export function analyzeDescriptionIntelligence(input: {
  content: ContentVersion;
  facts: readonly VerifiedPropertyFact[];
  searchIntent?: string;
  competitorPhrases?: readonly CompetitorPhraseObservation[];
  leadMagnetAssets?: readonly ReadyLeadMagnet[];
}): DescriptionIntelligenceReport {
  const semantic = analyzeSemanticCoverage({
    description: input.content.description,
    facts: input.facts,
    ...(input.searchIntent ? { searchIntent: input.searchIntent } : {}),
    ...(input.competitorPhrases ? { competitorPhrases: input.competitorPhrases } : {}),
  });
  const quality = analyzeQuality(input.content, input.facts, input.leadMagnetAssets ?? []);
  const buyerFit = analyzeBuyerFit(input.content, input.facts);
  const factIntegrity = analyzeFactIntegrity(input.content, input.facts);
  const baseValidation = validateContent(input.content, input.facts);
  if (semantic.unsupportedTerms.length) {
    quality.issues.push({
      code: "unsupported_semantic_terms",
      severity: "REVIEW",
      message: "В описание попали поисковые или конкурентные формулировки, которые не подтверждены фактами объекта: " + semantic.unsupportedTerms.join(", "),
    });
  }
  const deductions = quality.issues.reduce((sum, issue) => sum + (issue.severity === "BLOCK" ? 35 : issue.severity === "REVIEW" ? 8 : 0), 0);
  quality.score = Math.max(0, 100 - deductions);
  const issues = [...quality.issues, ...factIntegrity.issues];
  const verdict = baseValidation.status === "BLOCKED" || factIntegrity.status === "BLOCK" || issues.some((issue) => issue.severity === "BLOCK")
    ? "BLOCK"
    : baseValidation.status === "REVIEW" || factIntegrity.status === "REVIEW" || issues.some((issue) => issue.severity === "REVIEW")
      ? "REVIEW" : "PASS";
  return {
    semantic,
    buyerFit,
    quality,
    factIntegrity,
    verdict,
    scoreDisclaimer: "Диагностическая оценка редакционного качества, а не прогноз CTR, обращений, ранжирования или продаж. Эффективность устанавливается только на собственных сопоставимых данных и контролируемых экспериментах.",
  };
}
