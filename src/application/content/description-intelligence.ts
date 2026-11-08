import type { ContentVersion } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import { validateContent } from "./content-validator.js";
import { analyzeSemanticCoverage, type CompetitorPhraseObservation, type SemanticAnalysis } from "./semantic-intelligence.js";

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

export interface DescriptionIntelligenceReport {
  semantic: SemanticAnalysis;
  quality: {
    score: number;
    issues: DescriptionQualityIssue[];
    hook: { present: boolean; type: "FACTUAL" | "GENERIC" | "MISSING"; opening: string };
    cta: { present: boolean; examples: string[] };
    leadMagnet: { proposed: boolean; readyAssetCount: number; issues: string[] };
    readability: { sentenceCount: number; averageSentenceWords: number; longSentenceCount: number; longParagraphCount: number };
  };
  factIntegrity: FactIntegrityReport;
  verdict: "PASS" | "REVIEW" | "BLOCK";
  scoreDisclaimer: string;
}

const CTA_PATTERNS = [
  /напиш\w*\s+(?:в\s+)?(?:чат|сообщени|личн)/i,
  /позвон\w*/i,
  /свяж\w*\s+с\s+нами/i,
  /договор\w*\s+(?:о|на)\s+просмотр/i,
  /запиш\w*\s+на\s+просмотр/i,
  /зада\w*\s+вопрос/i,
  /получ\w*\s+(?:презентац|видеообзор|планировк)/i,
  /приходите\s+на\s+просмотр/i,
];

const LEAD_MAGNET_PATTERNS = [
  { kind: "PRESENTATION", pattern: /презентац/i },
  { kind: "VIDEO", pattern: /видео(?:обзор|тур|ролик)?/i },
  { kind: "FLOOR_PLAN", pattern: /планировк|схем\w*\s+квартир/i },
  { kind: "NEIGHBORHOOD_GUIDE", pattern: /гид\s+по\s+району|инфраструктурн\w*\s+гайд/i },
];

const GENERIC_OPENERS = /^(?:уютная|светлая|просторная|отличная|прекрасная|идеальная|шикарная|уникальная|замечательная)\b/i;
const FILLER = /\b(в настоящее время|на сегодняшний день|данный объект|имеется возможность|осуществляется продажа|представляем вашему вниманию|не упустите свой шанс|успейте приобрести|лучшее предложение)\b/gi;
const EMPTY_ADJECTIVES = /\b(уютн\w*|шикарн\w*|идеальн\w*|уникальн\w*|прекрасн\w*|невероятн\w*|роскошн\w*|лучш\w*|выгодн\w*)\b/gi;

function isTrusted(fact: VerifiedPropertyFact): boolean {
  return fact.provenance.source !== "ai" &&
    (fact.provenance.source !== "derived" || !!fact.provenance.verifiedAt);
}

function normalize(value: string): string {
  return value.toLocaleLowerCase("ru").replace(/ё/g, "е").replace(/\s+/g, " ").trim();
}

function extractNumericClaims(text: string): string[] {
  return [...text.matchAll(/\b\d+(?:[.,]\d+)?\s*(?:м²|м2|кв\.?\s*м|этаж(?:е|а|ей)?|минут\w*|км|лет|руб\w*|%)/gi)]
    .map((match) => match[0].trim());
}

function analyzeFactIntegrity(content: ContentVersion, facts: readonly VerifiedPropertyFact[]): FactIntegrityReport {
  const trusted = facts.filter(isTrusted);
  const trustedByKey = new Map(trusted.map((fact) => [fact.key, fact]));
  const declaredFactKeys = [...new Set(content.claims.map((claim) => claim.claim.split("=")[0] ?? ""))];
  const unsupportedDeclaredClaims = content.claims.filter((claim) => {
    const key = claim.claim.split("=")[0] ?? "";
    const fact = trustedByKey.get(key);
    return !fact || claim.claim !== key + "=" + String(fact.value).trim() ||
      claim.provenance.source === "ai";
  }).map((claim) => claim.claim);
  const fullText = content.title + "\n" + content.description;
  const knownNumbers = new Set(trusted.flatMap((fact) => {
    const matches = String(fact.value).match(/\d+(?:[.,]\d+)?/g) ?? [];
    return matches.map((value) => value.replace(",", "."));
  }));
  const suspiciousNumericClaims = extractNumericClaims(fullText).filter((claim) => {
    const number = claim.match(/\d+(?:[.,]\d+)?/)?.[0]?.replace(",", ".");
    return !!number && !knownNumbers.has(number);
  });
  const issues: DescriptionQualityIssue[] = [];
  for (const claim of unsupportedDeclaredClaims) {
    issues.push({ code: "unsupported_declared_fact:" + claim, severity: "BLOCK", message: "Заявленное доказательство не совпадает с подтверждённым фактом объекта: " + claim });
  }
  for (const claim of suspiciousNumericClaims) {
    issues.push({ code: "unmatched_numeric_claim:" + claim, severity: "REVIEW", message: "Числовое утверждение требует проверки по источнику объекта: " + claim });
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

function analyzeQuality(content: ContentVersion, facts: readonly VerifiedPropertyFact[], assets: readonly ReadyLeadMagnet[]): DescriptionIntelligenceReport["quality"] {
  const description = content.description.trim();
  const sentences = description.split(/[.!?]+/).map((part) => part.trim()).filter(Boolean);
  const firstSentence = sentences[0] ?? "";
  const trusted = facts.filter(isTrusted);
  const opening = firstSentence.slice(0, 220);
  const hookIsFactBased = trusted.some((fact) => {
    const value = normalize(String(fact.value));
    return value.length > 1 && normalize(opening).includes(value);
  }) || /\b(?:планировк|кухн\w*[- ]гостин|изолированн\w*\s+комнат|террас\w*|вид\s+на|ремонт|отделк|потолк\w*|балкон|лоджи)\b/i.test(opening);
  const hookType = !opening ? "MISSING" : hookIsFactBased ? "FACTUAL" : GENERIC_OPENERS.test(opening) ? "GENERIC" : "GENERIC";
  const ctaExamples = CTA_PATTERNS.filter((pattern) => pattern.test(description)).map((pattern) => description.match(pattern)?.[0] ?? "").filter(Boolean);
  const proposedLeadMagnetKinds = LEAD_MAGNET_PATTERNS.filter((item) => item.pattern.test(description)).map((item) => item.kind);
  const readyAssets = assets.filter((asset) => asset.ready && asset.approved && asset.deliverable);
  const leadMagnetIssues = proposedLeadMagnetKinds.filter((kind) => !readyAssets.some((asset) => asset.kind === kind))
    .map((kind) => "В тексте обещан материал типа " + kind + ", но нет подтверждённого готового и доступного файла.");
  const words = description.match(/[\p{L}\p{N}]+/gu) ?? [];
  const sentenceWordCounts = sentences.map((sentence) => sentence.match(/[\p{L}\p{N}]+/gu)?.length ?? 0);
  const paragraphs = description.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  const longSentenceCount = sentenceWordCounts.filter((count) => count > 28).length;
  const longParagraphCount = paragraphs.filter((paragraph) => (paragraph.match(/[\p{L}\p{N}]+/gu)?.length ?? 0) > 85).length;
  const averageSentenceWords = sentenceWordCounts.length ? Math.round(sentenceWordCounts.reduce((sum, count) => sum + count, 0) / sentenceWordCounts.length * 10) / 10 : 0;
  const issues: DescriptionQualityIssue[] = [];
  if (hookType === "MISSING") issues.push({ code: "hook_missing", severity: "REVIEW", message: "Нет осмысленного первого предложения, которое объясняет, почему покупателю стоит читать дальше." });
  else if (hookType === "GENERIC") issues.push({ code: "hook_not_grounded", severity: "REVIEW", message: "Начало не опирается на конкретное подтверждённое преимущество. Избегайте общего рекламного вступления." });
  if (!ctaExamples.length) issues.push({ code: "cta_missing", severity: "REVIEW", message: "Добавьте один понятный следующий шаг: задать вопрос, запросить готовый материал или договориться о просмотре." });
  if (leadMagnetIssues.length) for (const message of leadMagnetIssues) issues.push({ code: "lead_magnet_unavailable", severity: "BLOCK", message });
  if (FILLER.test(description)) issues.push({ code: "filler_language", severity: "REVIEW", message: "Есть канцелярские или пустые рекламные обороты. Замените их конкретной информацией." });
  FILLER.lastIndex = 0;
  const adjectives = description.match(EMPTY_ADJECTIVES) ?? [];
  EMPTY_ADJECTIVES.lastIndex = 0;
  if (adjectives.length >= 3) issues.push({ code: "empty_adjective_density", severity: "REVIEW", message: "Много оценочных прилагательных без доказательств. Покажите преимущества через факты." });
  if (longSentenceCount > 0) issues.push({ code: "long_sentences", severity: "REVIEW", message: "Есть слишком длинные предложения; проверьте, можно ли разбить их без потери смысла." });
  if (longParagraphCount > 0) issues.push({ code: "long_paragraphs", severity: "REVIEW", message: "Есть длинные абзацы, которые тяжело читать с телефона." });
  if (words.length > 0 && description.split(/[.!?]+/).length > 1 && (description.match(/!/g) ?? []).length >= 3) {
    issues.push({ code: "excessive_exclamations", severity: "REVIEW", message: "Много восклицательных знаков; текст может выглядеть как рекламный шум." });
  }
  const baseScore = 100;
  const deductions = issues.reduce((sum, issue) => sum + (issue.severity === "BLOCK" ? 35 : issue.severity === "REVIEW" ? 8 : 0), 0);
  return {
    score: Math.max(0, baseScore - deductions),
    issues,
    hook: { present: hookType !== "MISSING", type: hookType, opening },
    cta: { present: ctaExamples.length > 0, examples: ctaExamples },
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
  const factIntegrity = analyzeFactIntegrity(input.content, input.facts);
  const baseValidation = validateContent(input.content, input.facts);
  const issues = [...quality.issues, ...factIntegrity.issues];
  if (semantic.unsupportedTerms.length) {
    issues.push({
      code: "unsupported_semantic_terms",
      severity: "REVIEW",
      message: "В описание попали поисковые или конкурентные формулировки, которые не подтверждены фактами объекта: " + semantic.unsupportedTerms.join(", "),
    });
  }
  const verdict = baseValidation.status === "BLOCKED" || factIntegrity.status === "BLOCK" || issues.some((issue) => issue.severity === "BLOCK")
    ? "BLOCK"
    : baseValidation.status === "REVIEW" || factIntegrity.status === "REVIEW" || issues.some((issue) => issue.severity === "REVIEW")
      ? "REVIEW" : "PASS";
  return {
    semantic,
    quality: { ...quality, issues: quality.issues },
    factIntegrity,
    verdict,
    scoreDisclaimer: "Диагностическая оценка редакционного качества, а не прогноз CTR, обращений, ранжирования или продаж. Эффективность устанавливается только на собственных сопоставимых данных и контролируемых экспериментах.",
  };
}
