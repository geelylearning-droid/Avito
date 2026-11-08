import type { VerifiedPropertyFact } from "./content-engine.js";

export type SemanticClusterKind =
  | "OBJECT"
  | "GEOGRAPHY"
  | "LAYOUT"
  | "CONDITION"
  | "INFRASTRUCTURE"
  | "BUYER_INTENT"
  | "ATTRIBUTE";

export type SemanticTermStatus = "GROUNDED" | "NEEDS_VERIFICATION" | "OBSERVED_ONLY";

export interface CompetitorPhraseObservation {
  phrase: string;
  listingCount: number;
  sampleSize: number;
}

export interface SemanticTerm {
  term: string;
  cluster: SemanticClusterKind;
  status: SemanticTermStatus;
  source: "PROPERTY_FACT" | "BUYER_QUERY" | "COMPETITOR_OBSERVATION";
  matchedFactKeys: string[];
  prevalence?: number;
  note: string;
}

export interface SemanticAnalysis {
  terms: SemanticTerm[];
  coveredTerms: string[];
  missingGroundedTerms: string[];
  unsupportedTerms: string[];
  competitorObservations: Array<{
    phrase: string;
    listingCount: number;
    sampleSize: number;
    prevalence: number;
    status: "FREQUENCY_ONLY";
  }>;
  limitations: string[];
}

const STOP_WORDS = new Set([
  "и", "в", "во", "на", "с", "со", "по", "для", "из", "у", "к", "от", "до",
  "не", "это", "как", "что", "или", "а", "но", "за", "при", "без", "над",
  "под", "купить", "покупка", "продажа", "квартира", "квартиру", "недвижимость",
]);

const KEY_CLUSTER: Record<string, SemanticClusterKind> = {
  rooms: "OBJECT", propertyType: "OBJECT", areaM2: "OBJECT", complex: "GEOGRAPHY",
  address: "GEOGRAPHY", district: "GEOGRAPHY", city: "GEOGRAPHY", microdistrict: "GEOGRAPHY",
  layout: "LAYOUT", kitchenAreaM2: "LAYOUT", balcony: "LAYOUT", loggia: "LAYOUT",
  renovation: "CONDITION", finish: "CONDITION", condition: "CONDITION",
  transport: "INFRASTRUCTURE", infrastructure: "INFRASTRUCTURE", school: "INFRASTRUCTURE",
  kindergarten: "INFRASTRUCTURE", park: "INFRASTRUCTURE", metro: "INFRASTRUCTURE",
  view: "ATTRIBUTE", floor: "ATTRIBUTE", floorsTotal: "ATTRIBUTE", ceilingHeight: "ATTRIBUTE",
};

function normalize(value: string): string {
  return value.toLocaleLowerCase("ru").replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}

function tokens(value: string): string[] {
  return normalize(value).split(" ").filter((token) => token.length > 2 && !STOP_WORDS.has(token));
}

function clusterForFact(key: string): SemanticClusterKind {
  return KEY_CLUSTER[key] ?? (key.startsWith("transport") ? "INFRASTRUCTURE" : key.startsWith("feature") ? "ATTRIBUTE" : "ATTRIBUTE");
}

function isTrusted(fact: VerifiedPropertyFact): boolean {
  return fact.provenance.source !== "ai" &&
    (fact.provenance.source !== "derived" || !!fact.provenance.verifiedAt);
}

function factMatchesPhrase(fact: VerifiedPropertyFact, phrase: string): boolean {
  const value = normalize(String(fact.value));
  const candidate = normalize(phrase);
  if (!value || !candidate) return false;
  if (value.includes(candidate) || candidate.includes(value)) return true;
  if (fact.key === "rooms") {
    const roomCount = Number(value);
    const wordCounts: Record<string, number> = {
      однокомнатная: 1, однокомнатную: 1, однокомнатной: 1,
      двухкомнатная: 2, двухкомнатную: 2, двухкомнатной: 2,
      трехкомнатная: 3, трехкомнатную: 3, трехкомнатной: 3,
      трёхкомнатная: 3, трёхкомнатную: 3, трёхкомнатной: 3,
      четырехкомнатная: 4, четырехкомнатную: 4, четырехкомнатной: 4,
      четырёхкомнатная: 4, четырёхкомнатную: 4, четырёхкомнатной: 4,
      пятикомнатная: 5, пятикомнатную: 5, пятикомнатной: 5,
    };
    const compact = candidate.replace(/\\s+/g, "");
    const numericMatch = /^(\\d+)-?комнатн\\w*$/.exec(compact);
    if ((numericMatch && Number(numericMatch[1]) === roomCount) || wordCounts[compact] === roomCount) return true;
  }
  const factTokens = new Set(tokens(value));
  const phraseTokens = tokens(candidate);
  return phraseTokens.length > 0 && phraseTokens.every((token) => factTokens.has(token));
}

export function analyzeSemanticCoverage(input: {
  description: string;
  facts: readonly VerifiedPropertyFact[];
  searchIntent?: string;
  competitorPhrases?: readonly CompetitorPhraseObservation[];
}): SemanticAnalysis {
  const body = normalize(input.description);
  const trustedFacts = input.facts.filter(isTrusted);
  const terms: SemanticTerm[] = [];

  for (const fact of trustedFacts) {
    const value = String(fact.value).trim();
    if (!value) continue;
    const term = value.length > 100 ? value.slice(0, 100) : value;
    const covered = body.includes(normalize(term));
    terms.push({
      term,
      cluster: clusterForFact(fact.key),
      status: "GROUNDED",
      source: "PROPERTY_FACT",
      matchedFactKeys: [fact.key],
      note: covered ? "Подтверждённый факт используется в описании." : "Подтверждённый факт пока не раскрыт в описании; проверьте его пользу для покупателя.",
    });
  }

  if (input.searchIntent?.trim()) {
    const intentTokens = [...new Set(tokens(input.searchIntent))];
    for (const token of intentTokens) {
      const matchingFacts = trustedFacts.filter((fact) => factMatchesPhrase(fact, token));
      const alreadyExists = terms.some((term) => normalize(term.term) === token);
      if (alreadyExists) continue;
      const inCopy = body.split(" ").includes(token);
      terms.push({
        term: token,
        cluster: "BUYER_INTENT",
        status: matchingFacts.length > 0 ? "GROUNDED" : "NEEDS_VERIFICATION",
        source: "BUYER_QUERY",
        matchedFactKeys: matchingFacts.map((fact) => fact.key),
        note: matchingFacts.length > 0
          ? (inCopy ? "Фрагмент поискового намерения покрыт и связан с фактом." : "Релевантный фрагмент запроса можно естественно раскрыть.")
          : "Фрагмент запроса нельзя считать характеристикой объекта без подтверждающего факта.",
      });
    }
  }

  const competitorObservations = (input.competitorPhrases ?? []).map((item) => {
    const sampleSize = Math.max(0, Math.floor(item.sampleSize));
    const listingCount = Math.max(0, Math.min(sampleSize, Math.floor(item.listingCount)));
    const prevalence = sampleSize > 0 ? listingCount / sampleSize : 0;
    const phrase = item.phrase.trim().slice(0, 160);
    const matches = trustedFacts.filter((fact) => factMatchesPhrase(fact, phrase));
    const exists = body.includes(normalize(phrase));
    terms.push({
      term: phrase,
      cluster: "ATTRIBUTE",
      status: matches.length > 0 ? "GROUNDED" : "OBSERVED_ONLY",
      source: "COMPETITOR_OBSERVATION",
      matchedFactKeys: matches.map((fact) => fact.key),
      prevalence,
      note: matches.length > 0
        ? "Наблюдаемая формулировка соответствует фактам объекта; частота не доказывает эффективность."
        : "Рыночное наблюдение не подтверждает соответствие этому объекту и не является рекомендацией копировать фразу.",
    });
    return { phrase, listingCount, sampleSize, prevalence, status: "FREQUENCY_ONLY" as const, usedInDescription: exists };
  });

  const grounded = terms.filter((term) => term.status === "GROUNDED");
  const coveredTerms = grounded.filter((term) => body.includes(normalize(term.term))).map((term) => term.term);
  const missingGroundedTerms = grounded.filter((term) => !body.includes(normalize(term.term))).map((term) => term.term);
  const unsupportedTerms = terms.filter((term) => term.status === "NEEDS_VERIFICATION" || term.status === "OBSERVED_ONLY")
    .filter((term) => body.includes(normalize(term.term))).map((term) => term.term);

  return {
    terms,
    coveredTerms: [...new Set(coveredTerms)],
    missingGroundedTerms: [...new Set(missingGroundedTerms)],
    unsupportedTerms: [...new Set(unsupportedTerms)],
    competitorObservations,
    limitations: [
      "Частота фраз у конкурентов показывает распространённость, а не эффективность.",
      "Без авторитетного источника нельзя выводить просмотры, контакты, конверсию или поисковый объём конкурентов.",
      "Внешние поисковые подсказки не являются частотностью запросов внутри Avito.",
      "Отсутствие факта означает NEEDS_VERIFICATION, а не доказательство ложности характеристики.",
    ],
  };
}
