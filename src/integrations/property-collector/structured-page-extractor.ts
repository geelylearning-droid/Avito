import { parseFragment } from "parse5";

export type PageExtractionStrategy = "JSON_LD" | "MICRODATA" | "OPEN_GRAPH" | "META" | "HTML_TITLE" | "VISIBLE_TEXT";
export type PropertySubjectHint = "COMPLEX" | "BUILDING" | "LOT" | "DEVELOPER" | "UNRESOLVED";

export interface StructuredSubjectEntity {
  id: string;
  scope: "COMPLEX" | "BUILDING" | "LOT";
  name: string;
  /** Explicit unit identifier from structured data or a clearly numbered apartment label. */
  reference?: string;
  locator: string;
}

export interface StructuredSubjectRelation {
  parentEntityId: string;
  childEntityId: string;
  relation: "HAS_PART" | "CONTAINS_PLACE" | "CONTAINED_IN_PLACE" | "IS_PART_OF";
  locator: string;
}

export interface PageFieldCandidate {
  fieldKey: string;
  value: string;
  strategy: PageExtractionStrategy;
  locator: string;
  subjectHint: PropertySubjectHint;
  confidence: number;
  /** Exact visible source block when a normalized field value was extracted from it. */
  sourceExcerpt?: string;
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
  /** Explicit JSON-LD subject identities and parent-child links; never inferred from page layout or URL. */
  subjectEntities: StructuredSubjectEntity[];
  subjectRelations: StructuredSubjectRelation[];
  /** Full visible page context for research; only explicitly labelled fields become separate CANDIDATEs. */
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

function resolveStructuredEntityId(rawId: string, sourceUrl: string): string | undefined {
  try {
    return new URL(rawId, sourceUrl).toString();
  } catch {
    return undefined;
  }
}

function subjectHint(record: JsonRecord): PropertySubjectHint {
  const rawType = record["@type"];
  const types = (Array.isArray(rawType) ? rawType : [rawType])
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.toLowerCase());
  const classifications = new Set<PropertySubjectHint>();
  for (const type of types) {
    if (/apartmentcomplex|residentialcomplex|residentialdevelopment/.test(type)) classifications.add("COMPLEX");
    else if (/apartmentbuilding|residentialbuilding|building/.test(type)) classifications.add("BUILDING");
    else if (/apartment|residence|singlefamily|house/.test(type)) classifications.add("LOT");
    else if (/organization|corporation|realestateagent/.test(type)) classifications.add("DEVELOPER");
  }
  return classifications.size === 1 ? [...classifications][0]! : "UNRESOLVED";
}


function extractJsonLdSubjectGraph(
  value: unknown,
  scriptIndex: number,
  sourceUrl: string,
): { entities: StructuredSubjectEntity[]; relations: StructuredSubjectRelation[] } {
  const entities = new Map<string, StructuredSubjectEntity>();
  const conflictedIds = new Set<string>();
  const pending: Array<{
    fromId: string;
    toId: string;
    relation: StructuredSubjectRelation["relation"];
    locator: string;
  }> = [];
  const entityScope = (hint: PropertySubjectHint): StructuredSubjectEntity["scope"] | undefined =>
    hint === "COMPLEX" || hint === "BUILDING" || hint === "LOT" ? hint : undefined;
  const walk = (current: unknown, path: string, parent?: {
    id: string;
    scope: StructuredSubjectEntity["scope"];
    relation: StructuredSubjectRelation["relation"];
    reverse: boolean;
  }): void => {
    if (Array.isArray(current)) {
      current.forEach((item, index) => walk(item, path + "[" + index + "]", parent));
      return;
    }
    if (!current || typeof current !== "object") return;
    const record = current as JsonRecord;
    const scope = entityScope(subjectHint(record));
    const name = textValue(record.name);
    const rawId = typeof record["@id"] === "string" ? record["@id"].trim() : "";
    const resolvedId = rawId ? resolveStructuredEntityId(rawId, sourceUrl) : undefined;
    const id = scope && name
      ? (resolvedId || "jsonld:" + sourceUrl + ":" + scriptIndex + ":" + path)
      : resolvedId;
    if (scope && name && id) {
      const nameReference = name.match(/(?:квартира|апартамент|помещение)\s*(?:№|номер|#)?\s*([A-ZА-ЯЁ0-9][A-ZА-ЯЁ0-9/-]{0,20})/iu)?.[1];
      const reference = textValue(record.identifier) ?? textValue(record.unitReference) ??
        textValue(record.sku) ?? textValue(record.productID) ?? nameReference;
      const candidate: StructuredSubjectEntity = {
        id,
        scope,
        name,
        ...(reference ? { reference: reference.trim().slice(0, 80) } : {}),
        locator: "script[type=application/ld+json]#" + scriptIndex + "/" + path,
      };
      const previous = entities.get(id);
      if (previous && (previous.scope !== candidate.scope || previous.name !== candidate.name ||
          previous.reference !== candidate.reference)) {
        entities.delete(id);
        conflictedIds.add(id);
      } else if (!previous && !conflictedIds.has(id)) {
        entities.set(id, candidate);
      }
    }
    if (parent && id) {
      const parentEntity = entities.get(parent.id);
      const childEntity = entities.get(id);
      if (parentEntity && childEntity) {
        pending.push({
          fromId: parent.reverse ? id : parent.id,
          toId: parent.reverse ? parent.id : id,
          relation: parent.relation,
          locator: "script[type=application/ld+json]#" + scriptIndex + "/" + path,
        });
      } else {
        pending.push({
          fromId: parent.reverse ? id : parent.id,
          toId: parent.reverse ? parent.id : id,
          relation: parent.relation,
          locator: "script[type=application/ld+json]#" + scriptIndex + "/" + path,
        });
      }
    }
    if (!id || !scope) {
      // @id-only reference nodes are retained as relation endpoints and resolved after the graph walk.
    }
    const forwardKeys = ["hasPart", "containsPlace"] as const;
    const reverseKeys = ["containedInPlace", "isPartOf"] as const;
    for (const key of forwardKeys) {
      if (record[key] !== undefined && id && scope) {
        walk(record[key], path + "/" + key, { id, scope, relation: key === "hasPart" ? "HAS_PART" : "CONTAINS_PLACE", reverse: false });
      } else if (record[key] !== undefined) {
        walk(record[key], path + "/" + key);
      }
    }
    for (const key of reverseKeys) {
      if (record[key] !== undefined && id && scope) {
        walk(record[key], path + "/" + key, { id, scope, relation: key === "isPartOf" ? "IS_PART_OF" : "CONTAINED_IN_PLACE", reverse: true });
      } else if (record[key] !== undefined) {
        walk(record[key], path + "/" + key);
      }
    }
    for (const key of ["@graph", "@included", "mainEntity", "mainEntityOfPage"]) {
      if (record[key] !== undefined) walk(record[key], path + "/" + key);
    }
  };
  walk(value, "root");
  const validPair = (parent: StructuredSubjectEntity, child: StructuredSubjectEntity): boolean =>
    (parent.scope === "COMPLEX" && child.scope === "BUILDING") ||
    (parent.scope === "BUILDING" && child.scope === "LOT");
  const relations = [...new Map(pending
    .map((item) => {
      const parent = entities.get(item.fromId);
      const child = entities.get(item.toId);
      return parent && child && validPair(parent, child)
        ? [parent.id + "|" + child.id, {
            parentEntityId: parent.id,
            childEntityId: child.id,
            relation: item.relation,
            locator: item.locator,
          } satisfies StructuredSubjectRelation] as const
        : undefined;
    })
    .filter((item): item is readonly [string, StructuredSubjectRelation] => item !== undefined)).values()];
  return { entities: [...entities.values()], relations };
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
  // Leaf DIVs are included for common builder-based sites that do not use paragraphs for copy.
  const root = parseFragment(html) as unknown as VisibleHtmlNode;
  const blocks: VisibleTextBlock[] = [];
  const counters: Record<VisibleTextBlock["kind"], number> = {
    H1: 0, H2: 0, PARAGRAPH: 0, LIST_ITEM: 0,
  };
  let divCounter = 0;
  const blockChildren = new Set(["div", "p", "h1", "h2", "h3", "ul", "ol", "li", "section", "article", "main", "table", "tr", "dl"]);
  const excludedDivClass = /(?:menu|nav|header|footer|popup|modal|button|btn|form|input|icon|logo|social|cookie|cart|gallery|slider|image|breadcrumb|pagination|tab)/i;
  const maxBlocks = 40;
  let tableRowCounter = 0;
  let definitionListCounter = 0;
  const visit = (node: VisibleHtmlNode): void => {
    for (const child of node.childNodes ?? []) {
      const tag = child.tagName ?? "";
      if (NON_CONTENT_TAGS.has(tag) || isHiddenHtmlNode(child)) continue;
      const className = child.attrs?.find((attr) => attr.name === "class")?.value ?? "";
      const hasNestedBlock = (child.childNodes ?? []).some((nested) => blockChildren.has(nested.tagName ?? ""));
      const isLeafContentDiv = tag === "div" && !hasNestedBlock && !excludedDivClass.test(className);
      if (tag === "dl") {
        const listIndex = definitionListCounter++;
        const entries: VisibleHtmlNode[] = [];
        const collectDefinitionEntries = (nodes: VisibleHtmlNode[]): void => {
          for (const entry of nodes) {
            if (NON_CONTENT_TAGS.has(entry.tagName ?? "") || isHiddenHtmlNode(entry)) continue;
            if (entry.tagName === "dt" || entry.tagName === "dd") {
              entries.push(entry);
            } else if (entry.tagName === "div") {
              // HTML permits div wrappers around dt/dd groups; do not descend into
              // definitions or nested lists, where term/value ownership is ambiguous.
              collectDefinitionEntries(entry.childNodes ?? []);
            }
          }
        };
        collectDefinitionEntries(child.childNodes ?? []);
        let entryIndex = 0;
        while (entryIndex < entries.length) {
          const term = entries[entryIndex];
          if (term?.tagName !== "dt") {
            entryIndex += 1;
            continue;
          }
          const definition = entries[entryIndex + 1];
          const hasAdditionalDefinition = entries[entryIndex + 2]?.tagName === "dd";
          const label = visibleNodeText(term).replace(/\\s+/g, " ").trim();
          const value = definition?.tagName === "dd"
            ? visibleNodeText(definition).replace(/\\s+/g, " ").trim()
            : "";
          // Multiple definitions for one term are ambiguous and are not mapped.
          if (definition?.tagName === "dd" && !hasAdditionalDefinition && label && value) {
            const text = label + ": " + value;
            if (text.length >= 4 && text.length <= 700) {
              blocks.push({
                kind: "PARAGRAPH",
                text,
                locator: "dl[" + listIndex + "]/dt[" + entryIndex + "]+dd[" + (entryIndex + 1) + "]",
              });
              if (blocks.length >= maxBlocks) return;
            }
          }
          entryIndex += definition?.tagName === "dd" ? 2 : 1;
        }
        continue;
      }
      if (tag === "tr") {
        const rowIndex = tableRowCounter++;
        const cells = (child.childNodes ?? [])
          .filter((cell) => cell.tagName === "td" || cell.tagName === "th")
          .map((cell) => visibleNodeText(cell).replace(/\s+/g, " ").trim())
          .filter(Boolean);
        // Only a two-cell label/value row is unambiguous. Three-column rows need
        // unit/status interpretation and are intentionally left for document mapping.
        if (cells.length === 2) {
          const text = cells[0] + ": " + cells[1];
          if (text.length >= 4 && text.length <= 700) {
            blocks.push({ kind: "PARAGRAPH", text, locator: "tr[" + rowIndex + "]" });
            if (blocks.length >= maxBlocks) return;
          }
        }
        continue;
      }
      const kind = tag === "h1" ? "H1"
        : tag === "h2" ? "H2"
          : tag === "p" || isLeafContentDiv ? "PARAGRAPH"
            : tag === "li" ? "LIST_ITEM"
              : undefined;
      if (kind) {
        const text = visibleNodeText(child, kind === "LIST_ITEM").replace(/\s+/g, " ").trim();
        const minimumLength = kind === "H1" || kind === "LIST_ITEM" ? 4 : 24;
        if (text.length >= minimumLength && text.length <= 700 &&
            !/^(?:\$\(|(?:document|window)\.|function\s*\(|(?:var|let|const)\s+)/i.test(text)) {
          const index = kind === "PARAGRAPH" && isLeafContentDiv ? divCounter++ : counters[kind]++;
          blocks.push({ kind, text, locator: (isLeafContentDiv ? "div" : tag) + "[" + index + "]" });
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

function htmlAttribute(node: VisibleHtmlNode, name: string): string | undefined {
  return node.attrs?.find((attr) => attr.name === name)?.value;
}

function itemProperties(node: VisibleHtmlNode): string[] {
  return (htmlAttribute(node, "itemprop") ?? "").split(/\s+/).map((value) => value.trim()).filter(Boolean);
}

function isMicrodataScope(node: VisibleHtmlNode): boolean {
  return node.attrs?.some((attr) => attr.name === "itemscope") ?? false;
}

function microdataPropertyValue(node: VisibleHtmlNode): string | undefined {
  const tag = node.tagName ?? "";
  const attrName = tag === "meta" ? "content"
    : tag === "a" || tag === "area" || tag === "link" ? "href"
      : tag === "img" || tag === "source" || tag === "video" || tag === "audio" ? "src"
        : tag === "data" || tag === "meter" ? "value"
          : tag === "time" ? "datetime"
            : undefined;
  const attributeValue = attrName ? htmlAttribute(node, attrName) : undefined;
  const value = attributeValue ?? visibleNodeText(node).replace(/\s+/g, " ").trim();
  return value.trim() || undefined;
}

function appendMicrodataValue(record: JsonRecord, key: string, value: unknown): void {
  if (record[key] === undefined) record[key] = value;
  else if (Array.isArray(record[key])) (record[key] as unknown[]).push(value);
  else record[key] = [record[key], value];
}

function readMicrodataItem(scope: VisibleHtmlNode): JsonRecord {
  const itemType = htmlAttribute(scope, "itemtype") ?? "";
  const record = Object.assign(Object.create(null) as JsonRecord, { "@type": itemType.split(/\s+/).filter(Boolean) });
  const visit = (node: VisibleHtmlNode): void => {
    for (const child of node.childNodes ?? []) {
      if (NON_CONTENT_TAGS.has(child.tagName ?? "") || isHiddenHtmlNode(child)) continue;
      if (isMicrodataScope(child)) {
        const properties = itemProperties(child);
        if (properties.length > 0) {
          const nested = readMicrodataItem(child);
          for (const property of properties) appendMicrodataValue(record, property, nested);
        }
        // A nested item without itemprop is an independent subject, never a parent field.
        continue;
      }
      const properties = itemProperties(child);
      if (properties.length > 0) {
        const value = microdataPropertyValue(child);
        if (value !== undefined) {
          for (const property of properties) appendMicrodataValue(record, property, value);
        }
      }
      visit(child);
    }
  };
  visit(scope);

  // Some publishers put PostalAddress itemprops directly on the parent item.
  const directAddressFields = ["addressLocality", "addressRegion", "streetAddress", "postalCode"];
  const address = record.address && typeof record.address === "object" && !Array.isArray(record.address)
    ? record.address as JsonRecord
    : Object.create(null) as JsonRecord;
  for (const key of directAddressFields) {
    if (record[key] !== undefined && address[key] === undefined) address[key] = record[key];
  }
  if (Object.keys(address).length > 0) record.address = address;
  return record;
}

function microdataPathValues(record: JsonRecord, path: string): string[] {
  let values: unknown[] = [record];
  for (const segment of path.split(".")) {
    values = values.flatMap((current) => Array.isArray(current) ? current : [current])
      .map((current) => current && typeof current === "object"
        ? (current as JsonRecord)[segment]
        : undefined)
      .filter((value) => value !== undefined && value !== null);
  }
  return values.flatMap((value) => Array.isArray(value) ? value : [value])
    .map(textValue)
    .filter((value): value is string => value !== undefined);
}

function extractMicrodataCandidates(html: string): PageFieldCandidate[] {
  const root = parseFragment(html) as unknown as VisibleHtmlNode;
  const scopes: VisibleHtmlNode[] = [];
  const collectScopes = (node: VisibleHtmlNode): void => {
    for (const child of node.childNodes ?? []) {
      if (NON_CONTENT_TAGS.has(child.tagName ?? "") || isHiddenHtmlNode(child)) continue;
      if (isMicrodataScope(child)) scopes.push(child);
      collectScopes(child);
    }
  };
  collectScopes(root);

  const candidates: PageFieldCandidate[] = [];
  const parsedScopes = scopes.map((scope, scopeIndex) => {
    const record = readMicrodataItem(scope);
    return { scopeIndex, record, hint: subjectHint(record) };
  });
  const complexScopeCount = parsedScopes.filter((item) => item.hint === "COMPLEX").length;
  for (const { scopeIndex, record, hint: rawHint } of parsedScopes) {
    // Repeated complex scopes can be recommendation cards or duplicate entities; fail closed.
    const hint = rawHint === "COMPLEX" && complexScopeCount > 1 ? "UNRESOLVED" : rawHint;
    for (const mapping of JSON_LD_FIELDS) {
      const values = [...new Set(mapping.paths.flatMap((path) => microdataPathValues(record, path)))];
      for (const value of values) {
        const valuePath = mapping.paths.find((path) => microdataPathValues(record, path).includes(value)) ?? mapping.paths[0]!;
        addCandidate(candidates, {
          fieldKey: mapping.fieldKey,
          value,
          strategy: "MICRODATA",
          locator: "microdata[item" + scopeIndex + "]/" + valuePath,
          subjectHint: hint,
          confidence: Math.max(0.5, mapping.confidence - 0.02),
        });
      }
    }
  }
  return candidates;
}

function extractMicrodataSubjectGraph(
  html: string,
  sourceUrl: string,
): { entities: StructuredSubjectEntity[]; relations: StructuredSubjectRelation[] } {
  const root = parseFragment(html) as unknown as VisibleHtmlNode;
  const entities = new Map<string, StructuredSubjectEntity>();
  const conflictedIds = new Set<string>();
  const pending: StructuredSubjectRelation[] = [];
  let scopeIndex = 0;
  const visit = (node: VisibleHtmlNode, parent?: { id: string; scope: StructuredSubjectEntity["scope"] }): void => {
    let nextParent = parent;
    if (isMicrodataScope(node)) {
      const currentIndex = scopeIndex++;
      const record = readMicrodataItem(node);
      const hint = subjectHint(record);
      const scope = hint === "COMPLEX" || hint === "BUILDING" || hint === "LOT" ? hint : undefined;
      const name = textValue(record.name);
      const rawId = htmlAttribute(node, "itemid")?.trim();
      const resolvedId = rawId ? resolveStructuredEntityId(rawId, sourceUrl) : undefined;
      const id = scope && name
        ? (resolvedId || "microdata:" + sourceUrl + ":" + currentIndex)
        : undefined;
      if (id && scope && name) {
        const nameReference = name.match(/(?:квартира|апартамент|помещение)\s*(?:№|номер|#)?\s*([A-ZА-ЯЁ0-9][A-ZА-ЯЁ0-9/-]{0,20})/iu)?.[1];
        const reference = textValue(record.identifier) ?? textValue(record.unitReference) ??
          textValue(record.sku) ?? textValue(record.productID) ?? nameReference;
        const candidate: StructuredSubjectEntity = {
          id,
          scope,
          name,
          ...(reference ? { reference: reference.trim().slice(0, 80) } : {}),
          locator: "microdata[item" + currentIndex + "]",
        };
        const previous = entities.get(id);
        if (previous && (previous.scope !== candidate.scope || previous.name !== candidate.name ||
            previous.reference !== candidate.reference)) {
          entities.delete(id);
          conflictedIds.add(id);
        } else if (!previous && !conflictedIds.has(id)) {
          entities.set(id, candidate);
        }
        if (parent) {
          const relationshipProps = itemProperties(node).filter((property) =>
            ["hasPart", "containsPlace", "containedInPlace", "isPartOf"].includes(property));
          if (relationshipProps.length === 1) {
            const property = relationshipProps[0]!;
            const reverse = property === "containedInPlace" || property === "isPartOf";
            const parentEntityId = reverse ? id : parent.id;
            const childEntityId = reverse ? parent.id : id;
            const parentScope = reverse ? scope : parent.scope;
            const childScope = reverse ? parent.scope : scope;
            const validPair = (parentScope === "COMPLEX" && childScope === "BUILDING") ||
              (parentScope === "BUILDING" && childScope === "LOT");
            if (validPair) {
              pending.push({
                parentEntityId,
                childEntityId,
                relation: property as StructuredSubjectRelation["relation"],
                locator: "microdata[item" + currentIndex + "]",
              });
            }
          }
        }
        nextParent = { id, scope };
      }
    }
    for (const child of node.childNodes ?? []) {
      if (NON_CONTENT_TAGS.has(child.tagName ?? "") || isHiddenHtmlNode(child)) continue;
      visit(child, nextParent);
    }
  };
  visit(root);
  const relations = [...new Map(pending.map((relation) => [
    relation.parentEntityId + "|" + relation.childEntityId,
    relation,
  ])).values()];
  return { entities: [...entities.values()], relations };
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
function explicitComplexName(value: string): string | undefined {
  const quoted = value.match(/(?:^|[\s([{])(?:ЖК|жилой\s+комплекс|клубный\s+дом|дом\s+на\s+набережной)\s*[«"“„]([^»"”]+)[»"”]/i);
  const unquoted = quoted ? undefined : value.match(/(?:^|[\s([{])(?:ЖК|жилой\s+комплекс)\s+([^,.;:()[\]–—-]+?)(?=\s+(?:на|в|по|от|рядом|расположен|расположена|расположено|находится|строится|строительство|предусмотрен|предусмотрены|включает|состоит|предлагает|предлагаются|квартиры|планировки)(?:\s|$)|[.,;]|$)/i);
  const newBuild = quoted || unquoted ? undefined : value.match(/новостройке\s+[«"“„]?([А-ЯЁA-Z][^,.;|]+?)(?=\s+(?:без\s+посредников|на\s+сайте|от\s+застройщика|в\s+Воронеже)|[|,.;]|$)/i);
  const name = quoted?.[1] ?? unquoted?.[1] ?? newBuild?.[1];
  return name?.replace(/\s+/g, " ").trim() || undefined;
}

function explicitCityFromAddress(value: string): string | undefined {
  const match = value.match(/(?:^|[\s[(])(?:г\.\s*)?([А-ЯЁ][а-яё-]+(?:\s+[А-ЯЁ][а-яё-]+){0,2})\s*,\s*(?:ул\.|улица|проспект|пр-т|пер\.|переулок|бульвар|шоссе|набережная|наб\.)\s*/i);
  return match?.[1]?.replace(/\s+/g, " ").trim();
}

function explicitStreetFromAddress(value: string): string | undefined {
  const match = value.match(/(?:^|[\s[(])(?:г\.\s*)?[А-ЯЁ][а-яё-]+(?:\s+[А-ЯЁ][а-яё-]+){0,2}\s*,\s*((?:ул\.|улица|проспект|пр-т|пер\.|переулок|бульвар|шоссе|набережная|наб\.)[^)\]]{2,100})/i);
  return match?.[1]?.replace(/\s+(?:Смотреть|Подробнее|На карте).*$/i, "").replace(/[.;,]+$/, "").trim();
}

function extractExplicitVisibleTextCandidates(
  candidates: PageFieldCandidate[],
  blocks: readonly VisibleTextBlock[],
): void {
  for (const block of blocks) {
    if (block.kind === "H1") {
      const name = explicitComplexName(block.text);
      if (name) addCandidate(candidates, {
        fieldKey: "property.name",
        value: "ЖК " + name,
        strategy: "VISIBLE_TEXT",
        locator: block.locator,
        sourceExcerpt: block.text,
        subjectHint: "COMPLEX",
        confidence: 0.58,
      });
    }

    const address = block.text.match(/^\s*(?:адрес(?:\s+(?:жк|жилого\s+комплекса|комплекса|объекта))?|местоположение)\s*[:—-]\s*(.+?)\s*$/iu)?.[1];
    if (address) {
      const city = explicitCityFromAddress(address);
      const street = explicitStreetFromAddress(address);
      if (city) addCandidate(candidates, {
        fieldKey: "property.city",
        value: city,
        strategy: "VISIBLE_TEXT",
        locator: block.locator,
        sourceExcerpt: block.text,
        subjectHint: "COMPLEX",
        confidence: 0.56,
      });
      if (street) addCandidate(candidates, {
        fieldKey: "property.street",
        value: street,
        strategy: "VISIBLE_TEXT",
        locator: block.locator,
        sourceExcerpt: block.text,
        subjectHint: "COMPLEX",
        confidence: 0.56,
      });
    }

    const commissioning = block.text.match(/^\s*ввод\s+(?:корпуса\s+)?в\s+эксплуатацию\s*[:—-]\s*((?:[IVX]+\s*квартал\s+)?20\d{2}(?:\s*г(?:ода)?\.?)?|\d{1,2}\.\d{1,2}\.20\d{2})\s*$/iu)?.[1];
    if (commissioning) addCandidate(candidates, {
      fieldKey: "property.commissioning",
      value: commissioning.replace(/\s+/g, " ").trim(),
      strategy: "VISIBLE_TEXT",
      locator: block.locator,
      sourceExcerpt: block.text,
      subjectHint: "BUILDING",
      confidence: 0.56,
    });

    const handover = block.text.match(/^\s*передача\s+ключей(?:\s+по\s+корпусу)?\s*[:—-]\s*((?:[IVX]+\s*квартал\s+)?20\d{2}(?:\s*г(?:ода)?\.?)?|\d{1,2}\.\d{1,2}\.20\d{2})\s*$/iu)?.[1];
    if (handover) addCandidate(candidates, {
      fieldKey: "property.handover",
      value: handover.replace(/\s+/g, " ").trim(),
      strategy: "VISIBLE_TEXT",
      locator: block.locator,
      sourceExcerpt: block.text,
      subjectHint: "BUILDING",
      confidence: 0.56,
    });

    const floorsTotal = block.text.match(/^\s*(?:этажность(?:\s+(?:корпуса|дома|здания))?|количество\s+этажей)\s*[:—-]\s*(\d{1,2})\s*(?:этаж(?:а|ей)?)?\s*$/iu)?.[1];
    if (floorsTotal && Number(floorsTotal) >= 1 && Number(floorsTotal) <= 100) {
      addCandidate(candidates, {
        fieldKey: "property.floors_total",
        value: String(Number(floorsTotal)),
        strategy: "VISIBLE_TEXT",
        locator: block.locator,
        sourceExcerpt: block.text,
        subjectHint: "BUILDING",
        confidence: 0.56,
      });
    }

    const developer = block.text.match(/^\s*(?:застройщик|девелопер)\s*[:—-]\s*(.+?)\s*$/iu)?.[1]
      ?.split(/[;,|]/, 1)[0]
      ?.replace(/[.!]+$/, "")
      .trim();
    if (developer && developer.length >= 3 && developer.length <= 120 &&
        !/^(?:не указан|неизвестен|уточняется)$/iu.test(developer)) {
      addCandidate(candidates, {
        fieldKey: "property.developer",
        value: developer,
        strategy: "VISIBLE_TEXT",
        locator: block.locator,
        sourceExcerpt: block.text,
        subjectHint: "COMPLEX",
        confidence: 0.55,
      });
    }
  }
}

/**
 * A conservative metadata fallback for developer pages that publish no schema.org data.
 * The page title and a separate meta description must independently name the same project.
 * An explicit city/street address must also appear in title, description, or visible page text.
 * The resulting identity and description are still low-confidence CANDIDATE facts.
 */
function addConsistentMetadataIdentityCandidates(
  candidates: PageFieldCandidate[],
  pageTitle: string | undefined,
  visibleTextBlocks: VisibleTextBlock[],
): void {
  if (!pageTitle) return;
  const titleName = explicitComplexName(pageTitle);
  if (!titleName) return;

  const descriptions = candidates.filter((candidate) => candidate.fieldKey === "page.description");
  const matching = descriptions.filter((candidate) =>
    explicitComplexName(candidate.value)?.toLocaleLowerCase("ru") === titleName.toLocaleLowerCase("ru"));
  const conflicting = descriptions.some((candidate) => {
    const name = explicitComplexName(candidate.value);
    return name !== undefined && name.toLocaleLowerCase("ru") !== titleName.toLocaleLowerCase("ru");
  });
  const conflictingVisibleName = visibleTextBlocks.some((block) => {
    const quoted = block.text.match(/(?:^|[\s([{])(?:ЖК|жилой\s+комплекс|клубный\s+дом|дом\s+на\s+набережной)\s*[«"“„]([^»"”]+)[»"”]/i);
    return quoted?.[1] !== undefined &&
      quoted[1].toLocaleLowerCase("ru") !== titleName.toLocaleLowerCase("ru");
  });
  if (matching.length === 0 || conflicting || conflictingVisibleName) return;

  const addressSources = [
    ...(explicitCityFromAddress(pageTitle) ? [{ city: explicitCityFromAddress(pageTitle)!, street: explicitStreetFromAddress(pageTitle), strategy: "HTML_TITLE" as const, locator: "title" }] : []),
    ...matching.flatMap((candidate) => {
      const city = explicitCityFromAddress(candidate.value);
      return city ? [{ city, street: explicitStreetFromAddress(candidate.value), strategy: candidate.strategy, locator: candidate.locator }] : [];
    }),
    ...visibleTextBlocks.flatMap((block) => {
      const city = explicitCityFromAddress(block.text);
      return city ? [{ city, street: explicitStreetFromAddress(block.text), strategy: "VISIBLE_TEXT" as const, locator: block.locator }] : [];
    }),
  ];
  const cities = [...new Set(addressSources.map((source) => source.city.toLocaleLowerCase("ru")))];
  if (cities.length !== 1) return;
  const addressSource = addressSources[0]!;
  const description = matching.sort((left, right) => left.value.length - right.value.length)[0]!;

  addCandidate(candidates, {
    fieldKey: "property.name", value: "ЖК " + titleName, strategy: "HTML_TITLE",
    locator: "title", subjectHint: "COMPLEX", confidence: 0.62,
  });
  addCandidate(candidates, {
    fieldKey: "property.city", value: addressSource.city, strategy: addressSource.strategy,
    locator: addressSource.locator, subjectHint: "COMPLEX", confidence: 0.6,
  });
  const streetSource = addressSources.find((source) => source.street);
  if (streetSource?.street) addCandidate(candidates, {
    fieldKey: "property.street", value: streetSource.street, strategy: streetSource.strategy,
    locator: streetSource.locator, subjectHint: "COMPLEX", confidence: 0.58,
  });
  addCandidate(candidates, {
    fieldKey: "property.description", value: description.value, strategy: description.strategy,
    locator: description.locator, subjectHint: "COMPLEX", confidence: 0.55,
  });
}

export function extractStructuredPropertyPage(
  html: string,
  sourceUrl: string,
): StructuredPageExtraction {
  const candidates: PageFieldCandidate[] = [];
  let jsonLdBlocks = 0;
  let malformedJsonLdBlocks = 0;
  let metaTagsRead = 0;
  const subjectEntities = new Map<string, StructuredSubjectEntity>();
  const subjectRelations = new Map<string, StructuredSubjectRelation>();
  const conflictedSubjectEntityIds = new Set<string>();
  const addSubjectEntity = (entity: StructuredSubjectEntity): void => {
    if (conflictedSubjectEntityIds.has(entity.id)) return;
    const previous = subjectEntities.get(entity.id);
    if (previous && (previous.scope !== entity.scope || previous.name !== entity.name ||
        previous.reference !== entity.reference)) {
      subjectEntities.delete(entity.id);
      conflictedSubjectEntityIds.add(entity.id);
      return;
    }
    if (!previous) subjectEntities.set(entity.id, entity);
  };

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
      const subjectGraph = extractJsonLdSubjectGraph(parsed, jsonLdBlocks, sourceUrl);
      for (const entity of subjectGraph.entities) addSubjectEntity(entity);
      for (const relation of subjectGraph.relations) subjectRelations.set(relation.parentEntityId + "|" + relation.childEntityId, relation);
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

  candidates.push(...extractMicrodataCandidates(html));
  const microdataGraph = extractMicrodataSubjectGraph(html, sourceUrl);
  for (const entity of microdataGraph.entities) addSubjectEntity(entity);
  for (const relation of microdataGraph.relations) subjectRelations.set(relation.parentEntityId + "|" + relation.childEntityId, relation);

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

  const visibleTextBlocks = extractVisibleTextBlocks(html);
  extractExplicitVisibleTextCandidates(candidates, visibleTextBlocks);
  addConsistentMetadataIdentityCandidates(candidates, pageTitle, visibleTextBlocks);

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
    subjectEntities: [...subjectEntities.values()],
    subjectRelations: [...subjectRelations.values()].filter((relation) =>
      subjectEntities.has(relation.parentEntityId) && subjectEntities.has(relation.childEntityId) &&
      !conflictedSubjectEntityIds.has(relation.parentEntityId) && !conflictedSubjectEntityIds.has(relation.childEntityId)),
    visibleTextBlocks,
    diagnostics: {
      jsonLdBlocks,
      malformedJsonLdBlocks,
      metaTagsRead,
      duplicateCandidatesRemoved: candidates.length - unique.length,
    },
  };
}
