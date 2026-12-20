import { validatePublicHttpUrl } from "./safe-http-fetcher.js";

export type DiscoveredPageKind = "HTML_PAGE" | "DOCUMENT_CANDIDATE";

export interface DiscoveredPageCandidate {
  url: string;
  kind: DiscoveredPageKind;
  anchorText: string;
  title?: string;
  score: number;
  signals: string[];
}

export interface PageDiscoveryOptions {
  maxCandidates?: number;
}

const SIGNALS: Array<{ name: string; pattern: RegExp; score: number }> = [
  { name: "apartments", pattern: /квартир|апартамент|лот|помещен|выбрать квартиру|каталог квартир|apartments|units/i, score: 10 },
  { name: "layouts", pattern: /планиров|план квартир|план этажа|генплан|layout|floor.?plan/i, score: 9 },
  { name: "price_inventory", pattern: /цен|стоимост|наличи|выбрать лот|прайс|price|availability|inventory/i, score: 9 },
  { name: "project_documents", pattern: /документ|декларац|разрешени|проектн.*документ|pdf|rtf|document/i, score: 8 },
  { name: "construction", pattern: /ход строительств|этап строительств|готовност|срок сдач|строительств|construction|progress/i, score: 7 },
  { name: "mortgage_terms", pattern: /ипотек|рассроч|условия покуп|платеж|mortgage|payment|installment/i, score: 6 },
  { name: "location", pattern: /расположен|как добрат|инфраструктур|район|транспорт|локац|location|infrastructure/i, score: 5 },
  { name: "finishing", pattern: /отделк|предчистов|чистов|комплектац|finish|finishing/i, score: 5 },
  { name: "project_overview", pattern: /о проекте|жилой комплекс|преимуществ|архитектур|территори|about|project/i, score: 3 },
];

const TRACKING_PARAMS = new Set(["fbclid", "gclid", "yclid"]);

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_match, decimal: string) => {
      const codePoint = Number(decimal);
      return Number.isSafeInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_match, hexadecimal: string) => {
      const codePoint = Number.parseInt(hexadecimal, 16);
      return Number.isSafeInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : "";
    });
}

function attribute(attributes: string, name: string): string | undefined {
  const expression = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\x60]+))`, "i");
  const match = attributes.match(expression);
  const value = match?.[1] ?? match?.[2] ?? match?.[3];
  return value === undefined ? undefined : decodeHtmlEntities(value.trim());
}

function cleanAnchorText(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function normalizedUrl(url: URL): string {
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase().startsWith("utm_") || TRACKING_PARAMS.has(key.toLowerCase())) {
      url.searchParams.delete(key);
    }
  }
  url.hash = "";
  return url.toString();
}

function scorePage(url: URL, text: string, title?: string): { score: number; signals: string[] } {
  const haystack = `${url.pathname} ${url.search} ${text} ${title ?? ""}`.toLocaleLowerCase("ru");
  const signals: string[] = [];
  let score = 0;
  for (const signal of SIGNALS) {
    if (signal.pattern.test(haystack)) {
      score += signal.score;
      signals.push(signal.name);
    }
  }
  return { score, signals };
}

function isExcludedPath(pathname: string): boolean {
  return /(?:^|\/)(?:login|logout|signout|auth|account|profile|personal|cart|checkout|admin|api)(?:\/|$)/i.test(pathname);
}

function isDocumentPath(pathname: string): boolean {
  return /\.(?:pdf|docx?|rtf|xlsx?|pptx?)$/i.test(pathname);
}

/**
 * Extracts and ranks same-origin links from already-fetched HTML.
 * It does not fetch links, execute scripts, or infer property facts.
 */
export function discoverRelevantPages(
  html: string,
  baseUrl: string,
  options: PageDiscoveryOptions = {},
): DiscoveredPageCandidate[] {
  const base = validatePublicHttpUrl(baseUrl);
  const maxCandidates = options.maxCandidates ?? 20;
  if (!Number.isSafeInteger(maxCandidates) || maxCandidates < 1 || maxCandidates > 100) {
    throw new Error("Page discovery maxCandidates must be an integer from 1 to 100.");
  }

  const candidates = new Map<string, DiscoveredPageCandidate>();
  const anchorExpression = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi;
  for (const match of html.matchAll(anchorExpression)) {
    const attributes = match[1] ?? "";
    const rawHref = attribute(attributes, "href");
    if (!rawHref || rawHref.startsWith("#") || /^(?:javascript|data|mailto|tel|sms):/i.test(rawHref)) continue;

    let url: URL;
    try {
      url = validatePublicHttpUrl(new URL(rawHref, base).toString());
    } catch {
      continue;
    }
    if (url.origin !== base.origin || isExcludedPath(url.pathname)) continue;

    const anchorText = cleanAnchorText(match[2] ?? "");
    const title = attribute(attributes, "title");
    const { score, signals } = scorePage(url, anchorText, title);
    if (score <= 0) continue;

    const normalized = normalizedUrl(url);
    const kind = isDocumentPath(url.pathname) ? "DOCUMENT_CANDIDATE" : "HTML_PAGE";
    const candidate: DiscoveredPageCandidate = {
      url: normalized,
      kind,
      anchorText,
      ...(title ? { title } : {}),
      score,
      signals,
    };
    const previous = candidates.get(normalized);
    if (!previous || candidate.score > previous.score) candidates.set(normalized, candidate);
  }

  return [...candidates.values()]
    .sort((left, right) => right.score - left.score || left.url.localeCompare(right.url))
    .slice(0, maxCandidates);
}
