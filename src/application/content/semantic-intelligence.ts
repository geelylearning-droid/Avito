import type { VerifiedPropertyFact } from "./content-engine.js";

export type SemanticClusterKind =
  | "OBJECT" | "GEOGRAPHY" | "LAYOUT" | "CONDITION"
  | "INFRASTRUCTURE" | "BUYER_INTENT" | "ATTRIBUTE";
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
export interface SemanticClusterSummary {
  cluster: SemanticClusterKind;
  groundedTerms: number;
  coveredGroundedTerms: number;
  missingGroundedTerms: number;
  termsNeedingVerification: number;
  competitorObservations: number;
}
export interface SemanticAnalysis {
  terms: SemanticTerm[];
  coveredTerms: string[];
  missingGroundedTerms: string[];
  unsupportedTerms: string[];
  clusterSummary: SemanticClusterSummary[];
  competitorObservations: Array<{
    phrase: string; listingCount: number; sampleSize: number;
    prevalence: number; status: "FREQUENCY_ONLY"; usedInDescription: boolean;
  }>;
  limitations: string[];
}

const STOP_WORDS = new Set([
  "и", "в", "во", "на", "с", "со", "по", "для", "из", "у", "к", "от", "до",
  "не", "это", "как", "что", "или", "а", "но", "за", "при", "без", "над",
  "под", "купить", "покупка", "продажа", "квартира", "квартиру", "недвижимость",
]);
const KEY_CLUSTER: Record<string, SemanticClusterKind> = {
  rooms: "OBJECT", propertyType: "OBJECT", areaM2: "OBJECT",
  complex: "GEOGRAPHY", address: "GEOGRAPHY", district: "GEOGRAPHY",
  city: "GEOGRAPHY", microdistrict: "GEOGRAPHY",
  layout: "LAYOUT", kitchenAreaM2: "LAYOUT", balcony: "LAYOUT", loggia: "LAYOUT",
  renovation: "CONDITION", finish: "CONDITION", condition: "CONDITION",
  transport: "INFRASTRUCTURE", infrastructure: "INFRASTRUCTURE", school: "INFRASTRUCTURE",
  kindergarten: "INFRASTRUCTURE", park: "INFRASTRUCTURE", metro: "INFRASTRUCTURE",
  view: "ATTRIBUTE", floor: "ATTRIBUTE", floorsTotal: "ATTRIBUTE", ceilingHeight: "ATTRIBUTE",
};
const ROOM_WORDS: Record<string, number> = {
  однокомнатная: 1, однокомнатную: 1, однокомнатной: 1, однокомнатные: 1,
  двухкомнатная: 2, двухкомнатную: 2, двухкомнатной: 2, двухкомнатные: 2,
  трехкомнатная: 3, трехкомнатную: 3, трехкомнатной: 3, трехкомнатные: 3,
  трёхкомнатная: 3, трёхкомнатную: 3, трёхкомнатной: 3, трёхкомнатные: 3,
  четырехкомнатная: 4, четырехкомнатную: 4, четырехкомнатной: 4, четырехкомнатные: 4,
  четырёхкомнатная: 4, четырёхкомнатную: 4, четырёхкомнатной: 4, четырёхкомнатные: 4,
  пятикомнатная: 5, пятикомнатную: 5, пятикомнатной: 5, пятикомнатные: 5,
};

function normalize(value: string): string {
  return value.toLocaleLowerCase("ru").replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}
function tokens(value: string): string[] {
  return normalize(value).split(" ").filter((token) => token.length > 2 && !STOP_WORDS.has(token));
}
function stem(token: string): string {
  const endings = ["иями", "ями", "ами", "ого", "ему", "ыми", "ими", "ее", "ие", "ые", "ое", "ей", "ий", "ый", "ой", "ая", "яя", "ую", "юю", "ом", "ем", "ам", "ям", "ах", "ях", "ов", "ев", "ы", "и", "а", "я", "у", "ю", "е"];
  for (const ending of endings) {
    if (token.length > ending.length + 2 && token.endsWith(ending)) return token.slice(0, -ending.length);
  }
  return token;
}

function textContainsTerm(text: string, term: string): boolean {
  const termTokens = tokens(term).map(stem);
  const bodyTokens = tokens(text).map(stem);
  if (!termTokens.length) return false;
  for (let start = 0; start <= bodyTokens.length - termTokens.length; start++) {
    if (termTokens.every((token, index) => bodyTokens[start + index] === token)) return true;
  }
  return false;
}
function isTrusted(fact: VerifiedPropertyFact): boolean {
  return fact.provenance.source !== "ai" &&
    (fact.provenance.source !== "derived" || !!fact.provenance.verifiedAt);
}
function factMatchesPhrase(fact: VerifiedPropertyFact, phrase: string): boolean {
  const value = normalize(String(fact.value));
  const candidate = normalize(phrase);
  if (!value || !candidate) return false;
  const descriptor = PRESENCE_CLAIMS[fact.key];
  if (descriptor?.test(candidate)) {
    const state = presenceState(String(fact.value));
    const phraseSaysAbsent = /(?:^| )(?:без|нет|отсутствует)(?: |$)/i.test(candidate);
    const phraseSaysPresent = /(?:^| )(?:есть|имеется|предусмотрен|предусмотрена)(?: |$)/i.test(candidate);
    if (state === "PRESENT" && (phraseSaysPresent || !phraseSaysAbsent)) return true;
    if (state === "ABSENT" && phraseSaysAbsent) return true;
  }
  if (value === candidate || value.includes(candidate) || candidate.includes(value)) return true;
  if (fact.key === "rooms") {
    const count = Number(value);
    const compact = candidate.replace(/\s+/g, "");
    const numeric = /^(\d+)-?комнатн[а-яё]*$/.exec(compact);
    if ((numeric && Number(numeric[1]) === count) || ROOM_WORDS[compact] === count) return true;
  }
  const valueStems = new Set(tokens(value).map(stem));
  const phraseTokens = tokens(candidate).map(stem);
  return phraseTokens.length > 0 && phraseTokens.every((token) => valueStems.has(token));
}
function factTerm(fact: VerifiedPropertyFact): string {
  const value = String(fact.value).trim();
  if (fact.key === "rooms" && /^\d+$/.test(value)) return value + "-комнатная квартира";
  if (fact.key === "areaM2") return value + " м²";
  if (fact.key === "kitchenAreaM2") return "кухня " + value + " м²";
  if (fact.key === "floor") return value + " этаж";
  if (fact.key === "floorsTotal") return value + " этажей";
  return value.length > 100 ? value.slice(0, 100) : value;
}
const PRESENCE_CLAIMS: Record<string, RegExp> = {
  balcony: /балкон[а-яё]*/i,
  loggia: /лоджи[а-яё]*/i,
  parking: /парковк[а-яё]*/i,
  storage: /кладов[а-яё]*|гардеробн[а-яё]*/i,
};

function presenceState(value: string): "PRESENT" | "ABSENT" | undefined {
  const normalized = normalize(value);
  if (/^(?:нет|не|false|0|отсутствует|без)$/.test(normalized) ||
      /(?:^| )(?:нет|отсутствует|без)(?: |$)/.test(normalized)) return "ABSENT";
  if (/^(?:да|true|1|есть|имеется)$/.test(normalized) ||
      /(?:^| )(?:есть|имеется|предусмотрен|предусмотрена)(?: |$)/.test(normalized)) return "PRESENT";
  return undefined;
}

export function factContradictsText(fact: VerifiedPropertyFact, text: string): boolean {
  const descriptor = PRESENCE_CLAIMS[fact.key];
  if (!descriptor || !isTrusted(fact)) return false;
  const state = presenceState(String(fact.value));
  if (!state) return false;
  return text.split(/[.!?;\n]+/u).some((sentence) => {
    const body = normalize(sentence);
    const matches = [...body.matchAll(new RegExp(descriptor.source, "giu"))];
    return matches.some((match) => {
      const matchStart = match.index ?? 0;
      const matchEnd = matchStart + match[0].length;
      const before = body.slice(Math.max(0, matchStart - 28), matchStart);
      const after = body.slice(matchEnd, Math.min(body.length, matchEnd + 20));
      const saysAbsent =
        /(?:без|нет|отсутствует|не)\s*(?:[\p{L}]+\s*){0,2}$/iu.test(before) ||
        /^\s*(?:нет|отсутствует)(?:\s|$)/iu.test(after);
      const saysPresent =
        /(?:есть|имеется|предусмотрен[ао]?)\s*(?:[\p{L}]+\s*){0,2}$/iu.test(before) ||
        /^\s*(?:есть|имеется)(?:\s|$)/iu.test(after);
      return state === "PRESENT" ? saysAbsent : saysPresent;
    });
  });
}
function factAppearsInText(fact: VerifiedPropertyFact, text: string): boolean {
  if (factContradictsText(fact, text)) return false;
  const body = normalize(text.replace(/м²/giu, "м2"));
  const value = normalize(String(fact.value));
  if (!value) return false;

  // Allow an exact monetary fact to use the common Russian "млн ₽" shorthand.
  // This is a numeric equivalence check, not fuzzy matching or a rounded estimate.
  if (/^(?:priceRubles|price|purchaseCost)$/i.test(fact.key)) {
    const compactAmount = String(fact.value).replace(/\s+/g, "").replace(/[^\d.,-]/g, "");
    const exactAmount = Number(compactAmount.replace(",", "."));
    if (Number.isFinite(exactAmount) && exactAmount > 0) {
      // A currency marker is mandatory: "6,45 млн пользователей" is not a price.
      const millionAmounts = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*млн\s*(?:₽|руб(?:лей|ля)?)/giu)];
      if (millionAmounts.some((match) =>
        Math.round(Number(match[1]!.replace(",", ".")) * 1_000_000) === Math.round(exactAmount),
      )) return true;
    }
  }

  if (fact.key === "rooms") {
    const count = Number(value);
    const roomPattern = new RegExp("(?:^|\\s)" + count + "\\s*комнатн[а-я]*", "i");
    return roomPattern.test(body) || tokens(body).some((token) => ROOM_WORDS[token] === count);
  }
  if (["areaM2", "kitchenAreaM2"].includes(fact.key)) {
    // normalize() turns both a Russian decimal comma and a decimal point into whitespace.
    // Match the normalized number as a sequence so 33,2 m² remains linked to 33.2.
    const number = value.replace(/\s+/g, "\\s+");
    return new RegExp("(?:^|\\s)" + number + "\\s*(?:м2|кв\\s*м|квадратн\\w*\\s+метр\\w*)", "i").test(body);
  }
  if (fact.key === "floor" || fact.key === "floorsTotal") {
    return new RegExp("(?:^|\\s)" + value.replace(".", "\\.") + "\\s*(?:этаж\\w*|/)", "i").test(body);
  }
  if (body.includes(value)) return true;
  const factTokens = tokens(value).map(stem);
  const bodyTokens = new Set(tokens(body).map(stem));
  const factNumbers: string[] = value.match(/\d+(?:[.,]\d+)?/g) ?? [];
  const bodyNumbers: string[] = body.match(/\d+(?:[.,]\d+)?/g) ?? [];
  return factTokens.length > 0 &&
    factTokens.every((token) => bodyTokens.has(token)) &&
    factNumbers.every((number) => bodyNumbers.includes(normalize(number)));
}

export function isVerifiedFactExpressedInText(fact: VerifiedPropertyFact, text: string): boolean {
  return isTrusted(fact) && factAppearsInText(fact, text);
}

export function verifiedFactSupportsPhrase(fact: VerifiedPropertyFact, phrase: string): boolean {
  return isTrusted(fact) && factMatchesPhrase(fact, phrase);
}

export function analyzeSemanticCoverage(input: {
  description: string;
  facts: readonly VerifiedPropertyFact[];
  searchIntent?: string;
  competitorPhrases?: readonly CompetitorPhraseObservation[];
}): SemanticAnalysis {
  const trustedFacts = input.facts.filter(isTrusted);
  const terms: SemanticTerm[] = [];
  for (const fact of trustedFacts) {
    const term = factTerm(fact);
    if (!term) continue;
    const covered = factAppearsInText(fact, input.description);
    terms.push({
      term, cluster: KEY_CLUSTER[fact.key] ?? (fact.key.startsWith("transport") ? "INFRASTRUCTURE" : "ATTRIBUTE"),
      status: "GROUNDED", source: "PROPERTY_FACT", matchedFactKeys: [fact.key],
      note: covered ? "Подтверждённый факт раскрыт в описании." : "Факт подтверждён, но его формулировка не обнаружена в описании; проверьте полезность для покупателя.",
    });
  }

  if (input.searchIntent?.trim()) {
    for (const token of [...new Set(tokens(input.searchIntent))]) {
      const matchingFacts = trustedFacts.filter((fact) => factMatchesPhrase(fact, token));
      if (terms.some((term) => normalize(term.term) === token)) continue;
      const inCopy = textContainsTerm(input.description, token);
      terms.push({
        term: token, cluster: "BUYER_INTENT",
        status: matchingFacts.length > 0 ? "GROUNDED" : "NEEDS_VERIFICATION",
        source: "BUYER_QUERY", matchedFactKeys: matchingFacts.map((fact) => fact.key),
        note: matchingFacts.length > 0
          ? (inCopy ? "Фрагмент поискового намерения покрыт и связан с фактом." : "Релевантный фрагмент запроса можно естественно раскрыть.")
          : "Фрагмент запроса нельзя считать характеристикой объекта без подтверждающего факта.",
      });
    }
  }

  const competitorObservations = (input.competitorPhrases ?? []).map((item) => {
    const sampleSize = Number.isFinite(item.sampleSize) ? Math.max(0, Math.floor(item.sampleSize)) : 0;
    const listingCount = Number.isFinite(item.listingCount) ? Math.max(0, Math.min(sampleSize, Math.floor(item.listingCount))) : 0;
    const prevalence = sampleSize > 0 ? listingCount / sampleSize : 0;
    const phrase = item.phrase.trim().slice(0, 160);
    const matches = trustedFacts.filter((fact) => factMatchesPhrase(fact, phrase));
    const exists = normalize(input.description).includes(normalize(phrase));
    terms.push({
      term: phrase, cluster: "ATTRIBUTE",
      status: matches.length > 0 ? "GROUNDED" : "OBSERVED_ONLY",
      source: "COMPETITOR_OBSERVATION", matchedFactKeys: matches.map((fact) => fact.key), prevalence,
      note: matches.length > 0
        ? "Наблюдаемая формулировка совместима с фактами объекта; частота не доказывает эффективность."
        : "Рыночное наблюдение не подтверждает соответствие этому объекту и не является рекомендацией копировать фразу.",
    });
    return { phrase, listingCount, sampleSize, prevalence, status: "FREQUENCY_ONLY" as const, usedInDescription: exists };
  });

  const coveredTerms = terms.filter((term) => term.status === "GROUNDED" && (
    term.source === "PROPERTY_FACT"
      ? term.matchedFactKeys.some((key) => {
          const fact = trustedFacts.find((candidate) => candidate.key === key);
          return !!fact && factAppearsInText(fact, input.description);
        })
      : textContainsTerm(input.description, term.term)
  )).map((term) => term.term);
  const missingGroundedTerms = terms.filter((term) => term.status === "GROUNDED" && !coveredTerms.includes(term.term)).map((term) => term.term);
  const unsupportedTerms = terms.filter((term) => term.status === "NEEDS_VERIFICATION" || term.status === "OBSERVED_ONLY")
    .filter((term) => normalize(input.description).includes(normalize(term.term))).map((term) => term.term);

  const clusterSummary = [...new Set(terms.map((term) => term.cluster))].map((cluster) => {
      const clusterTerms = terms.filter((term) => term.cluster === cluster);
      return {
        cluster,
        groundedTerms: clusterTerms.filter((term) => term.status === "GROUNDED").length,
        coveredGroundedTerms: clusterTerms.filter((term) => term.status === "GROUNDED" && coveredTerms.includes(term.term)).length,
        missingGroundedTerms: clusterTerms.filter((term) => term.status === "GROUNDED" && !coveredTerms.includes(term.term)).length,
        termsNeedingVerification: clusterTerms.filter((term) => term.status === "NEEDS_VERIFICATION").length,
        competitorObservations: clusterTerms.filter((term) => term.source === "COMPETITOR_OBSERVATION").length,
      };
    });
  return {
    terms, coveredTerms: [...new Set(coveredTerms)], missingGroundedTerms: [...new Set(missingGroundedTerms)],
    unsupportedTerms: [...new Set(unsupportedTerms)], clusterSummary, competitorObservations,
    limitations: [
      "Частота фраз у конкурентов показывает распространённость, а не эффективность.",
      "Без авторитетного источника нельзя выводить просмотры, контакты, конверсию или поисковый объём конкурентов.",
      "Внешние поисковые подсказки не являются частотностью запросов внутри Avito.",
      "Отсутствие факта означает NEEDS_VERIFICATION, а не доказательство ложности характеристики.",
      "Семантическое совпадение использует консервативные текстовые правила и требует проверки человеком при неоднозначной формулировке.",
    ],
  };
}
