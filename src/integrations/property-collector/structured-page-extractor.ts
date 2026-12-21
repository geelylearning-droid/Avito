import { parseFragment } from "parse5";

export type PageExtractionStrategy = "JSON_LD" | "OPEN_GRAPH" | "META" | "HTML_TITLE";
export type PropertySubjectHint = "COMPLEX" | "BUILDING" | "LOT" | "DEVELOPER" | "UNRESOLVED";

export interface PageFieldCandidate {
  fieldKey: string;
  value: string;
  strategy: PageExtractionStrategy;
  locator: string;
  subjectHint: PropertySubjectHint;
  confidence: number;
}

export interface VisibleTextBlock {
  kind: "H1" | "H2" | "PARAGRAPH" | "LIST_ITEM";
  text: string;
  locator: string;
}

export interface StructuredPageExtraction {
  pageTitle?: string;
  canonicalUrl?: string;
  candidates: PageFieldCandidate[];
  /** Visible page context retained for research only; never mapped to passport facts automatically. */
  visibleTextBlocks: VisibleTextBlock[];
  diagnostics: {
    jsonLdBlocks: number;
    malformedJsonLdBlocks: number;
    metaTagsRead: number;
    duplicateCandidatesRemoved: number;
  };
}

type JsonRecord = Record<string, unknown>;

const META_FIELD_MAP: Record<string, { fieldKey: string; confidence: number }> = {
  "og:title": { fieldKey: "page.title", confidence: 0.72 },
  "og:description": { fieldKey: "page.description", confidence: 0.68 },
  "og:image": { fieldKey: "media.image", confidence: 0.65 },
  "twitter:title": { fieldKey: "page.title", confidence: 0.62 },
  "twitter:description": { fieldKey: "page.description", confidence: 0.6 },
  "description": { fieldKey: "page.description", confidence: 0.58 },
};

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .trim();
}

function textValue(value: unknown): string | undefined {
  if (typeof value === "string" || typeof value === "number") {
    const result = String(value).trim();
    return result || undefined;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const result = textValue(item);
      if (result) return result;
    }
  }
  if (value && typeof value === "object") {
    const record = value as JsonRecord;
    for (const key of ["name", "value", "url", "@id"]) {
      const result = textValue(record[key]);
      if (result) return result;
    }
  }
  return undefined;
}

function readPath(record: JsonRecord, path: string): unknown {
  return path.split(".").reduce<unknown>((current, key) => {
    if (Array.isArray(current)) return current[0] && typeof current[0] === "object"
      ? (current[0] as JsonRecord)[key] : undefined;
    if (!current || typeof current !== "object") return undefined;
    return (current as JsonRecord)[key];
  }, record);
}

function collectJsonLdNodes(value: unknown, output: JsonRecord[]): void {
  if (Array.isArray(value)) {
    for (const item of value) collectJsonLdNodes(item, output);
    return;
  }
  if (!value || typeof value !== "object") return;
  const record = value as JsonRecord;
  if (typeof record["@type"] === "string" || Array.isArray(record["@type"])) output.push(record);
  for (const key of ["@graph", "@included", "mainEntity", "mainEntityOfPage"]) {
    if (record[key]) collectJsonLdNodes(record[key], output);
  }
}

function subjectHint(record: JsonRecord): PropertySubjectHint {
  const rawType = record["@type"];
  const types = (Array.isArray(rawType) ? rawType : [rawType])
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.toLowerCase());
  if (types.some((type) => /apartmentcomplex|residentialcomplex|residentialdevelopment/.test(type))) return "COMPLEX";
  if (types.some((type) => /apartment|residence|singlefamily|house/.test(type))) return "LOT";
  if (types.some((type) => /organization|corporation|realestateagent/.test(type))) return "DEVELOPER";
  if (types.some((type) => /building/.test(type))) return "BUILDING";
  return "UNRESOLVED";
}

const JSON_LD_FIELDS: Array<{ fieldKey: string; paths: string[]; confidence: number }> = [
  { fieldKey: "property.name", paths: ["name", "headline"], confidence: 0.78 },
  { fieldKey: "property.description", paths: ["description"], confidence: 0.72 },
  { fieldKey: "property.price", paths: ["offers.price", "price"], confidence: 0.8 },
  { fieldKey: "property.currency", paths: ["offers.priceCurrency", "priceCurrency"], confidence: 0.8 },
  { fieldKey: "property.area", paths: ["floorSize.value", "floorSize", "floorArea.value", "floorArea"], confidence: 0.78 },
  { fieldKey: "property.rooms", paths: ["numberOfRooms", "numberOfBedrooms"], confidence: 0.76 },
  { fieldKey: "property.city", paths: ["address.addressLocality", "address.addressRegion"], confidence: 0.78 },
  { fieldKey: "property.street", paths: ["address.streetAddress"], confidence: 0.78 },
  { fieldKey: "property.postal_code", paths: ["address.postalCode"], confidence: 0.78 },
  { fieldKey: "property.image", paths: ["image", "photo"], confidence: 0.7 },
  { fieldKey: "property.developer", paths: ["developer.name", "builder.name", "brand.name"], confidence: 0.72 },
  { fieldKey: "property.latitude", paths: ["geo.latitude"], confidence: 0.8 },
  { fieldKey: "property.longitude", paths: ["geo.longitude"], confidence: 0.8 },
];

interface VisibleHtmlNode {
  nodeName: string;
  tagName?: string;
  value?: string;
  attrs?: Array<{ name: string; value: string }>;
  childNodes?: VisibleHtmlNode[];
}

const NON_CONTENT_TAGS = new Set([
  "script", "style", "noscript", "svg", "nav", "header", "footer",
  "aside", "form", "template", "iframe",
]);

function visibleNodeText(node: VisibleHtmlNode, skipNestedLists = false): string {
  if (node.nodeName === "#text") return node.value ?? "";
  if (node.tagName === "br") return " ";
  if (skipNestedLists && (node.tagName === "ul" || node.tagName === "ol")) return "";
  return (node.childNodes ?? []).map((child) => visibleNodeText(child, skipNestedLists)).join(" ");
}

function isHiddenHtmlNode(node: VisibleHtmlNode): boolean {
  const attrs = node.attrs ?? [];
  if (attrs.some((attr) => attr.name === "hidden")) return true;
  if (attrs.some((attr) => attr.name === "aria-hidden" && attr.value.trim().toLowerCase() === "true")) return true;
  const style = attrs.find((attr) => attr.name === "style")?.value ?? "";
  return /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\s*(?:;|$)/i.test(style);
}

function extractVisibleTextBlocks(html: string): VisibleTextBlock[] {
  // parse5 builds a standards-aware inert tree; only allowlisted text blocks are projected.
  const root = parseFragment(html) as unknown as VisibleHtmlNode;
  const blocks: VisibleTextBlock[] = [];
  const counters: Record<VisibleTextBlock["kind"], number> = {
    H1: 0, H2: 0, PARAGRAPH: 0, LIST_ITEM: 0,
  };
  const maxBlocks = 40;
  const visit = (node: VisibleHtmlNode): void => {
    for (const child of node.childNodes ?? []) {
      const tag = child.tagName ?? "";
      if (NON_CONTENT_TAGS.has(tag) || isHiddenHtmlNode(child)) continue;
      const kind = tag === "h1" ? "H1"
        : tag === "h2" ? "H2"
          : tag === "p" ? "PARAGRAPH"
            : tag === "li" ? "LIST_ITEM"
              : undefined;
      if (kind) {
        const text = visibleNodeText(child, kind === "LIST_ITEM").replace(/\s+/g, " ").trim();
        if (text.length >= 24 && text.length <= 700) {
          const index = counters[kind]++;
          blocks.push({ kind, text, locator: tag + "[" + index + "]" });
          if (blocks.length >= maxBlocks) return;
        }
        if (kind === "LIST_ITEM") {
          for (const nested of child.childNodes ?? []) {
            if (nested.tagName === "ul" || nested.tagName === "ol") visit(nested);
            if (blocks.length >= maxBlocks) return;
          }
        }
        continue;
      }
      visit(child);
      if (blocks.length >= maxBlocks) return;
    }
  };
  visit(root);
  return blocks;
}

function addCandidate(
  candidates: PageFieldCandidate[],
  candidate: PageFieldCandidate,
): void {
  if (!candidate.value.trim()) return;
  candidates.push(candidate);
}

/**
 * Extracts structured-data candidates from already-fetched HTML.
 * This function performs no network access and never marks facts as verified.
 */
export function extractStructuredPropertyPage(
  html: string,
  sourceUrl: string,
): StructuredPageExtraction {
  const candidates: PageFieldCandidate[] = [];
  let jsonLdBlocks = 0;
  let malformedJsonLdBlocks = 0;
  let metaTagsRead = 0;

  const canonicalMatch = html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["'][^>]*>/i)
    ?? html.match(/<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["'][^>]*>/i);
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const pageTitle = titleMatch?.[1] ? decodeHtml(titleMatch[1].replace(/<[^>]+>/g, "")) : undefined;
  const canonicalUrl = canonicalMatch?.[1] ? decodeHtml(canonicalMatch[1]) : sourceUrl;

  const jsonLdPattern = /<script\b(?=[^>]*type=["']application\/ld\+json["'])[^>]*>([\s\S]*?)<\/script>/gi;
  for (const match of html.matchAll(jsonLdPattern)) {
    jsonLdBlocks += 1;
    try {
      const parsed: unknown = JSON.parse((match[1] ?? "").trim());
      const nodes: JsonRecord[] = [];
      collectJsonLdNodes(parsed, nodes);
      for (const [nodeIndex, node] of nodes.entries()) {
        const hint = subjectHint(node);
        for (const mapping of JSON_LD_FIELDS) {
          for (const path of mapping.paths) {
            const value = textValue(readPath(node, path));
            if (!value) continue;
            addCandidate(candidates, {
              fieldKey: mapping.fieldKey,
              value,
              strategy: "JSON_LD",
              locator: `script[type=application/ld+json]#${jsonLdBlocks}/node[${nodeIndex}]/${path}`,
              subjectHint: hint,
              confidence: mapping.confidence,
            });
            break;
          }
        }
      }
    } catch {
      malformedJsonLdBlocks += 1;
    }
  }

  const metaPattern = /<meta\b([^>]+)>/gi;
  for (const match of html.matchAll(metaPattern)) {
    const attrs = match[1] ?? "";
    const key = attrs.match(/(?:property|name)=["']([^"']+)["']/i)?.[1]?.toLowerCase();
    const content = attrs.match(/content=["']([^"']*)["']/i)?.[1];
    if (!key || content === undefined) continue;
    metaTagsRead += 1;
    const mapping = META_FIELD_MAP[key];
    if (!mapping) continue;
    addCandidate(candidates, {
      fieldKey: mapping.fieldKey,
      value: decodeHtml(content),
      strategy: key.startsWith("og:") ? "OPEN_GRAPH" : "META",
      locator: `meta[${key}]`,
      subjectHint: "UNRESOLVED",
      confidence: mapping.confidence,
    });
  }

  if (pageTitle) {
    addCandidate(candidates, {
      fieldKey: "page.title",
      value: pageTitle,
      strategy: "HTML_TITLE",
      locator: "title",
      subjectHint: "UNRESOLVED",
      confidence: 0.5,
    });
  }

  const seen = new Set<string>();
  const unique = candidates.filter((candidate) => {
    const key = [candidate.fieldKey, candidate.value.toLowerCase(), candidate.strategy].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return {
    ...(pageTitle ? { pageTitle } : {}),
    ...(canonicalUrl ? { canonicalUrl } : {}),
    candidates: unique,
    visibleTextBlocks: extractVisibleTextBlocks(html),
    diagnostics: {
      jsonLdBlocks,
      malformedJsonLdBlocks,
      metaTagsRead,
      duplicateCandidatesRemoved: candidates.length - unique.length,
    },
  };
}
