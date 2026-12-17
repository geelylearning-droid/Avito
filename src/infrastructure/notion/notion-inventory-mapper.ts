import type { NotionDataSourceSnapshot, NotionInventoryPage, NotionPropertySchemaEntry } from "./notion-inventory-source.js";
import type { PropertyIdentityReference } from "../../application/ingestion/property-identity-resolution.js";

export const NOTION_PROPERTY_TECHNICAL_NAMESPACE = "notion_property_inventory_v1";
export const NOTION_COMPLEX_TECHNICAL_NAMESPACE = "notion_complex_registry_v1";

export const NOTION_PROPERTY_REQUIRED_TYPES = {
  object_title: "title",
  source_namespace: "rich_text",
  source_record_id: "rich_text",
  source_revision: "rich_text",
  observed_at: "date",
  complex: "relation",
  price_rub_amount: "number",
  price_comment: "rich_text",
  rooms: "number",
  area_total_m2: "number",
  area_living_m2: "number",
  area_kitchen_m2: "number",
  building_year: "number",
  ceiling_height_m: "number",
  floor: "number",
  floors_total: "number",
  balcony: "rich_text",
  bathroom: "rich_text",
  furniture: "rich_text",
  renovation: "rich_text",
  ownership_type: "rich_text",
  deal_type: "select",
  object_type: "select",
  region: "rich_text",
  source_notes: "rich_text",
  event_at: "date",
  last_verified_at: "date",
  review_status: "select",
  identity_status: "select",
  property_status: "select",
  agency_relationship: "select",
  address: "rich_text",
  city: "rich_text",
  district: "rich_text",
  building: "rich_text",
  entrance: "rich_text",
  photos_links: "rich_text",
  documents_links: "rich_text",
} as const;

export const NOTION_COMPLEX_REQUIRED_TYPES = {
  complex_name: "title",
  source_namespace: "rich_text",
  complex_source_id: "rich_text",
  review_status: "select",
  city: "rich_text",
  region: "rich_text",
  address: "rich_text",
  developer: "rich_text",
  building_class: "select",
  construction_technology: "rich_text",
  floors: "number",
  ceiling_height_m: "number",
  handover_date: "date",
  finishing: "rich_text",
  territory: "rich_text",
  parking: "rich_text",
  security: "rich_text",
  infrastructure: "rich_text",
  transport: "rich_text",
  official_website: "url",
  passport_source_links: "rich_text",
  notes: "rich_text",
  last_verified_at: "date",
} as const;

export function createNotionInventorySourceConfigs(input: {
  propertyDataSourceId: string;
  complexDataSourceId: string;
  scopeKey: string;
}): {
  properties: {
    dataSourceId: string;
    sourceKey: typeof NOTION_PROPERTY_TECHNICAL_NAMESPACE;
    scopeKey: string;
    requiredProperties: readonly string[];
    maxRecords: 10_000;
  };
  complexes: {
    dataSourceId: string;
    sourceKey: typeof NOTION_COMPLEX_TECHNICAL_NAMESPACE;
    scopeKey: string;
    requiredProperties: readonly string[];
    maxRecords: 10_000;
  };
} {
  if (!input.propertyDataSourceId.trim() || !input.complexDataSourceId.trim() || !input.scopeKey.trim()) {
    throw new Error("NOTION_SOURCE_CONFIGURATION_INVALID");
  }
  return {
    properties: {
      dataSourceId: input.propertyDataSourceId,
      sourceKey: NOTION_PROPERTY_TECHNICAL_NAMESPACE,
      scopeKey: input.scopeKey,
      requiredProperties: Object.keys(NOTION_PROPERTY_REQUIRED_TYPES),
      maxRecords: 10_000,
    },
    complexes: {
      dataSourceId: input.complexDataSourceId,
      sourceKey: NOTION_COMPLEX_TECHNICAL_NAMESPACE,
      scopeKey: input.scopeKey,
      requiredProperties: Object.keys(NOTION_COMPLEX_REQUIRED_TYPES),
      maxRecords: 10_000,
    },
  };
}

export interface NotionMappingIssue {
  code:
    | "SCHEMA_PROPERTY_MISSING"
    | "SCHEMA_PROPERTY_TYPE_MISMATCH"
    | "SCHEMA_SELECT_OPTIONS_MISSING"
    | "UNKNOWN_SELECT_OPTION"
    | "PAGE_PROPERTY_MISSING"
    | "PAGE_PROPERTY_ID_MISMATCH"
    | "INVALID_TYPED_VALUE"
    | "SOURCE_NAMESPACE_MISSING"
    | "AGENCY_SOURCE_ID_MISSING"
    | "COMPLEX_RELATION_MISSING"
    | "COMPLEX_RELATION_AMBIGUOUS"
    | "COMPLEX_RELATION_UNRESOLVED"
    | "DUPLICATE_AGENCY_SOURCE_ID"
    | "DUPLICATE_COMPLEX_SOURCE_ID"
    | "DUPLICATE_NOTION_PAGE_ID"
    | "SOURCE_REVIEW_BLOCKED"
    | "SOURCE_IDENTITY_REQUIRES_REVIEW";
  message: string;
  property?: string;
}

export interface NotionFieldProvenance {
  sourcePageId: string;
  sourcePageUrl?: string;
  propertyId: string;
  propertyName: string;
  propertyType: string;
  rawValue: unknown;
  sourceLastEditedTime: string;
  observedAt: string;
}

export interface NotionMappedComplex {
  sourcePageId: string;
  sourcePageUrl?: string;
  technicalNamespace: typeof NOTION_COMPLEX_TECHNICAL_NAMESPACE;
  sourceNamespace?: string;
  externalSourceId?: string;
  complexName?: string;
  reviewStatus?: string;
  values: Record<string, string | number | undefined>;
  provenance: Record<string, NotionFieldProvenance>;
  issues: NotionMappingIssue[];
  readiness: "NEEDS_REVIEW" | "QUARANTINED";
}

export interface NotionMappedProperty {
  sourcePageId: string;
  sourcePageUrl?: string;
  technicalNamespace: typeof NOTION_PROPERTY_TECHNICAL_NAMESPACE;
  /** Notion page ID is the stable technical source record ID. */
  sourceRecordId: string;
  /** Agency's external business ID; never substitute the Notion page ID. */
  externalSourceId?: string;
  sourceNamespace?: string;
  externalPropertyKey?: string;
  sourceRevision?: string;
  sourceRevisionOrigin?: "EXPLICIT_SOURCE_REVISION" | "NOTION_LAST_EDITED_TIME_FALLBACK";
  sourceLastEditedTime: string;
  observedAt: string;
  sourceReviewStatus?: string;
  sourceIdentityStatus?: string;
  sourcePropertyStatus?: string;
  /** Never inferred from Notion select; legal relationship requires independent evidence. */
  agencyRelationship: "UNVERIFIED";
  /** Notion property status is retained, but canonical lifecycle remains UNKNOWN. */
  canonicalPropertyStatus: "UNKNOWN";
  complexPageId?: string;
  complex?: NotionMappedComplex;
  values: Record<string, string | number | undefined>;
  sourceReferences: { photos?: string; documents?: string };
  provenance: Record<string, NotionFieldProvenance>;
  issues: NotionMappingIssue[];
  readiness: "NEEDS_REVIEW" | "QUARANTINED";
}

export interface NotionMappedInventory {
  properties: NotionMappedProperty[];
  complexes: NotionMappedComplex[];
  issues: NotionMappingIssue[];
  /** Transport-complete read is not proof of a transactionally consistent Notion snapshot. */
  snapshotConsistency: "UNVERIFIED";
  queueEligible: false;
  blockers: readonly string[];
  readiness: "PREVIEW_ONLY" | "QUARANTINED";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function schemaIndex(snapshot: NotionDataSourceSnapshot): Map<string, NotionPropertySchemaEntry> {
  return new Map(snapshot.schema.map(entry => [entry.name, entry]));
}

function readRawProperty(
  page: NotionInventoryPage,
  schema: NotionPropertySchemaEntry | undefined,
  name: string,
): { raw: Record<string, unknown>; issue?: NotionMappingIssue } | undefined {
  if (!schema) return undefined;
  const candidate = page.properties[name];
  if (!isRecord(candidate)) return undefined;
  if (typeof candidate.id === "string" && candidate.id !== schema.id) {
    return {
      raw: candidate,
      issue: { code: "PAGE_PROPERTY_ID_MISMATCH", property: name, message: `Property ID changed for ${name}; snapshot schema and page payload disagree.` },
    };
  }
  return { raw: candidate };
}

function typedValue(raw: Record<string, unknown>, expectedType: string, allowedOptions?: readonly string[]): string | number | undefined {
  const actualType = typeof raw.type === "string" ? raw.type : expectedType;
  if (actualType !== expectedType) throw new Error("property_type_mismatch");
  const value = raw[expectedType];
  if (expectedType === "title" || expectedType === "rich_text") {
    if (!Array.isArray(value)) throw new Error("text_value_invalid");
    const text = value.map(part => {
      if (!isRecord(part)) throw new Error("text_segment_invalid");
      if (typeof part.plain_text === "string") return part.plain_text;
      if (isRecord(part.text) && typeof part.text.content === "string") return part.text.content;
      throw new Error("text_segment_unsupported");
    }).join("");
    return text || undefined;
  }
  if (expectedType === "number") {
    if (value === null || value === undefined) return undefined;
    if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("number_value_invalid");
    return value;
  }
  if (expectedType === "select") {
    if (value === null || value === undefined) return undefined;
    if (!isRecord(value) || typeof value.name !== "string") throw new Error("select_value_invalid");
    if (!allowedOptions || !allowedOptions.includes(value.name)) throw new Error("select_option_unknown");
    return value.name;
  }
  if (expectedType === "url") {
    if (value === null || value === undefined) return undefined;
    if (typeof value !== "string") throw new Error("url_value_invalid");
    return value;
  }
  if (expectedType === "date") {
    if (value === null || value === undefined) return undefined;
    if (!isRecord(value) || typeof value.start !== "string" || !Number.isFinite(Date.parse(value.start))) {
      throw new Error("date_value_invalid");
    }
    return value.start;
  }
  throw new Error("unsupported_property_type");
}

function relationIds(raw: Record<string, unknown>): string[] {
  if (raw.type !== "relation" || !Array.isArray(raw.relation)) throw new Error("relation_value_invalid");
  if (raw.has_more === true) throw new Error("relation_truncated");
  const ids: string[] = [];
  for (const entry of raw.relation) {
    if (!isRecord(entry) || typeof entry.id !== "string" || !entry.id.trim()) throw new Error("relation_id_invalid");
    ids.push(entry.id);
  }
  return ids;
}

function readField(
  page: NotionInventoryPage,
  schema: Map<string, NotionPropertySchemaEntry>,
  name: string,
  expectedType: string,
  observedAt: string,
  issues: NotionMappingIssue[],
  provenance: Record<string, NotionFieldProvenance>,
): string | number | undefined {
  const schemaEntry = schema.get(name);
  if (!schemaEntry) {
    issues.push({ code: "SCHEMA_PROPERTY_MISSING", property: name, message: `Required Notion property ${name} is absent from the source schema.` });
    return undefined;
  }
  if (schemaEntry.type !== expectedType) {
    issues.push({ code: "SCHEMA_PROPERTY_TYPE_MISMATCH", property: name, message: `Expected ${name} type ${expectedType}; received ${schemaEntry.type}.` });
    return undefined;
  }
  if (expectedType === "select" && !schemaEntry.options) {
    issues.push({ code: "SCHEMA_SELECT_OPTIONS_MISSING", property: name, message: `Select options for ${name} are unavailable; refusing to interpret source values.` });
    return undefined;
  }
  const found = readRawProperty(page, schemaEntry, name);
  if (!found) {
    issues.push({ code: "PAGE_PROPERTY_MISSING", property: name, message: `Page payload does not contain property ${name}.` });
    return undefined;
  }
  if (found.issue) {
    issues.push(found.issue);
    return undefined;
  }
  try {
    const value = typedValue(found.raw, expectedType, schemaEntry.options);
    provenance[name] = {
      sourcePageId: page.pageId,
      ...(page.url ? { sourcePageUrl: page.url } : {}),
      propertyId: schemaEntry.id,
      propertyName: name,
      propertyType: expectedType,
      rawValue: found.raw[expectedType],
      sourceLastEditedTime: page.lastEditedTime,
      observedAt,
    };
    return value;
  } catch (error) {
    const unknownOption = error instanceof Error && error.message === "select_option_unknown";
    issues.push({ code: unknownOption ? "UNKNOWN_SELECT_OPTION" : "INVALID_TYPED_VALUE", property: name, message: unknownOption ? `Notion select value for ${name} is not present in the discovered schema options.` : `Notion value for ${name} does not match its declared ${expectedType} type.` });
    return undefined;
  }
}

function readComplexRelation(
  page: NotionInventoryPage,
  schema: Map<string, NotionPropertySchemaEntry>,
  observedAt: string,
  issues: NotionMappingIssue[],
  provenance: Record<string, NotionFieldProvenance>,
): string | undefined {
  const entry = schema.get("complex");
  if (!entry || entry.type !== "relation") {
    issues.push({ code: "SCHEMA_PROPERTY_TYPE_MISMATCH", property: "complex", message: "The object-to-complex relation is missing or is not a relation." });
    return undefined;
  }
  const found = readRawProperty(page, entry, "complex");
  if (!found) {
    issues.push({ code: "PAGE_PROPERTY_MISSING", property: "complex", message: "The object page has no complex relation payload." });
    return undefined;
  }
  if (found.issue) {
    issues.push(found.issue);
    return undefined;
  }
  try {
    const ids = relationIds(found.raw);
    provenance.complex = {
      sourcePageId: page.pageId,
      ...(page.url ? { sourcePageUrl: page.url } : {}),
      propertyId: entry.id,
      propertyName: "complex",
      propertyType: "relation",
      rawValue: found.raw.relation,
      sourceLastEditedTime: page.lastEditedTime,
      observedAt,
    };
    if (ids.length === 0) issues.push({ code: "COMPLEX_RELATION_MISSING", property: "complex", message: "Object has no linked residential complex." });
    else if (ids.length > 1) issues.push({ code: "COMPLEX_RELATION_AMBIGUOUS", property: "complex", message: "Object links to more than one residential complex." });
    return ids.length === 1 ? ids[0] : undefined;
  } catch {
    issues.push({ code: "INVALID_TYPED_VALUE", property: "complex", message: "Complex relation payload is invalid or truncated." });
    return undefined;
  }
}

function mapComplexPage(
  page: NotionInventoryPage,
  snapshot: NotionDataSourceSnapshot,
  observedAt: string,
): NotionMappedComplex {
  const schema = schemaIndex(snapshot);
  const issues: NotionMappingIssue[] = [];
  const provenance: Record<string, NotionFieldProvenance> = {};
  const values: Record<string, string | number | undefined> = {};
  for (const [name, type] of Object.entries(NOTION_COMPLEX_REQUIRED_TYPES)) {
    values[name] = readField(page, schema, name, type, observedAt, issues, provenance);
  }
  const sourceNamespace = (values.source_namespace as string | undefined)?.trim() || undefined;
  const externalSourceId = (values.complex_source_id as string | undefined)?.trim() || undefined;
  if (!sourceNamespace) issues.push({ code: "SOURCE_NAMESPACE_MISSING", property: "source_namespace", message: "Complex source namespace is required." });
  if (!externalSourceId) issues.push({ code: "AGENCY_SOURCE_ID_MISSING", property: "complex_source_id", message: "Stable external complex ID is required." });
  if (values.review_status === "Есть конфликт" || values.review_status === "Отклонён") {
    issues.push({ code: "SOURCE_REVIEW_BLOCKED", property: "review_status", message: "Complex source review status indicates a conflict or rejection." });
  }
  return {
    sourcePageId: page.pageId,
    ...(page.url ? { sourcePageUrl: page.url } : {}),
    technicalNamespace: NOTION_COMPLEX_TECHNICAL_NAMESPACE,
    ...(sourceNamespace ? { sourceNamespace } : {}),
    ...(externalSourceId ? { externalSourceId } : {}),
    ...(typeof values.complex_name === "string" ? { complexName: values.complex_name } : {}),
    ...(typeof values.review_status === "string" ? { reviewStatus: values.review_status } : {}),
    values,
    provenance,
    issues,
    readiness: issues.length ? "QUARANTINED" : "NEEDS_REVIEW",
  };
}

export function mapNotionInventorySnapshots(input: {
  propertySnapshot: NotionDataSourceSnapshot;
  complexSnapshot: NotionDataSourceSnapshot;
  observedAt: string;
}): NotionMappedInventory {
  if (!Number.isFinite(Date.parse(input.observedAt))) throw new Error("observedAt must be a valid ISO timestamp");
  if (input.propertySnapshot.readStatus !== "COMPLETE" || input.complexSnapshot.readStatus !== "COMPLETE") {
    throw new Error("NOTION_SNAPSHOT_INCOMPLETE");
  }
  const complexes = input.complexSnapshot.pages.map(page => mapComplexPage(page, input.complexSnapshot, input.observedAt));
  const complexPageCounts = new Map<string, number>();
  for (const complex of complexes) complexPageCounts.set(complex.sourcePageId, (complexPageCounts.get(complex.sourcePageId) ?? 0) + 1);
  for (const complex of complexes) {
    if ((complexPageCounts.get(complex.sourcePageId) ?? 0) > 1) {
      complex.issues.push({ code: "DUPLICATE_NOTION_PAGE_ID", message: "Duplicate Notion page ID appeared in the same data-source snapshot." });
      complex.readiness = "QUARANTINED";
    }
  }
  const complexByPageId = new Map(complexes.filter(complex => (complexPageCounts.get(complex.sourcePageId) ?? 0) === 1).map(complex => [complex.sourcePageId, complex]));
  const complexCounts = new Map<string, number>();
  for (const complex of complexes) {
    if (complex.externalSourceId && complex.sourceNamespace) {
      const key = JSON.stringify([complex.sourceNamespace, complex.externalSourceId]);
      complexCounts.set(key, (complexCounts.get(key) ?? 0) + 1);
    }
  }
  for (const complex of complexes) {
    if (complex.externalSourceId && complex.sourceNamespace &&
        (complexCounts.get(JSON.stringify([complex.sourceNamespace, complex.externalSourceId])) ?? 0) > 1) {
      complex.issues.push({ code: "DUPLICATE_COMPLEX_SOURCE_ID", property: "complex_source_id", message: "Duplicate complex business ID inside the same source namespace." });
      complex.readiness = "QUARANTINED";
    }
  }

  const properties: NotionMappedProperty[] = input.propertySnapshot.pages.map(page => {
    const schema = schemaIndex(input.propertySnapshot);
    const issues: NotionMappingIssue[] = [];
    const provenance: Record<string, NotionFieldProvenance> = {};
    const values: Record<string, string | number | undefined> = {};
    for (const [name, type] of Object.entries(NOTION_PROPERTY_REQUIRED_TYPES)) {
      values[name] = readField(page, schema, name, type, input.observedAt, issues, provenance);
    }
    const sourceNamespaceRaw = values.source_namespace as string | undefined;
    const externalSourceIdRaw = values.source_record_id as string | undefined;
    const sourceNamespace = sourceNamespaceRaw?.trim() || undefined;
    const externalSourceId = externalSourceIdRaw?.trim() || undefined;
    if (!sourceNamespace) issues.push({ code: "SOURCE_NAMESPACE_MISSING", property: "source_namespace", message: "Property source namespace is required." });
    if (!externalSourceId) issues.push({ code: "AGENCY_SOURCE_ID_MISSING", property: "source_record_id", message: "Stable agency source_record_id is required." });
    if (values.review_status === "Есть конфликт" || values.review_status === "Отклонён") {
      issues.push({ code: "SOURCE_REVIEW_BLOCKED", property: "review_status", message: "Property source review status indicates a conflict or rejection." });
    }
    if (values.identity_status === "Дубликат" || values.identity_status === "Требует решения" || values.identity_status === "Не сопоставлен") {
      issues.push({ code: "SOURCE_IDENTITY_REQUIRES_REVIEW", property: "identity_status", message: "Source identity status requires manual resolution; no canonical identity is inferred." });
    }

    const relationSchema = schema.get("complex");
    const complexPageId = relationSchema ? readComplexRelation(page, schema, input.observedAt, issues, provenance) : undefined;
    const complex = complexPageId ? complexByPageId.get(complexPageId) : undefined;
    if (complexPageId && !complex) {
      issues.push({ code: "COMPLEX_RELATION_UNRESOLVED", property: "complex", message: "Linked complex page is not present in the complete complex snapshot." });
    }
    if (complex?.readiness === "QUARANTINED") {
      issues.push({ code: "COMPLEX_RELATION_UNRESOLVED", property: "complex", message: "Linked complex record is quarantined and cannot be used." });
    }
    const explicitRevision = (values.source_revision as string | undefined)?.trim() || undefined;
    const sourceLastEditedTime = page.lastEditedTime;
    const sourceRevision = explicitRevision || sourceLastEditedTime;
    const sourceRevisionOrigin = explicitRevision ? "EXPLICIT_SOURCE_REVISION" : "NOTION_LAST_EDITED_TIME_FALLBACK";
    const externalKey = externalSourceId;

    return {
      sourcePageId: page.pageId,
      ...(page.url ? { sourcePageUrl: page.url } : {}),
      technicalNamespace: NOTION_PROPERTY_TECHNICAL_NAMESPACE,
      sourceRecordId: page.pageId,
      ...(externalSourceId ? { externalSourceId } : {}),
      ...(sourceNamespace ? { sourceNamespace } : {}),
      ...(externalKey ? { externalPropertyKey: externalKey } : {}),
      ...(sourceRevision ? { sourceRevision } : {}),
      sourceRevisionOrigin,
      sourceLastEditedTime,
      observedAt: input.observedAt,
      ...(typeof values.review_status === "string" ? { sourceReviewStatus: values.review_status } : {}),
      ...(typeof values.identity_status === "string" ? { sourceIdentityStatus: values.identity_status } : {}),
      ...(typeof values.property_status === "string" ? { sourcePropertyStatus: values.property_status } : {}),
      agencyRelationship: "UNVERIFIED",
      canonicalPropertyStatus: "UNKNOWN",
      ...(complexPageId ? { complexPageId } : {}),
      ...(complex ? { complex } : {}),
      values,
      sourceReferences: {
        ...(typeof values.photos_links === "string" ? { photos: values.photos_links } : {}),
        ...(typeof values.documents_links === "string" ? { documents: values.documents_links } : {}),
      },
      provenance,
      issues,
      readiness: issues.length ? "QUARANTINED" : "NEEDS_REVIEW",
    };
  });

  const propertyPageCounts = new Map<string, number>();
  for (const property of properties) propertyPageCounts.set(property.sourcePageId, (propertyPageCounts.get(property.sourcePageId) ?? 0) + 1);
  for (const property of properties) {
    if ((propertyPageCounts.get(property.sourcePageId) ?? 0) > 1) {
      property.issues.push({ code: "DUPLICATE_NOTION_PAGE_ID", message: "Duplicate Notion page ID appeared in the same data-source snapshot." });
      property.readiness = "QUARANTINED";
    }
  }

  const externalCounts = new Map<string, number>();
  for (const property of properties) {
    if (property.externalPropertyKey && property.sourceNamespace) {
      const key = JSON.stringify([property.sourceNamespace, property.externalPropertyKey]);
      externalCounts.set(key, (externalCounts.get(key) ?? 0) + 1);
    }
  }
  for (const property of properties) {
    const key = property.externalPropertyKey && property.sourceNamespace
      ? JSON.stringify([property.sourceNamespace, property.externalPropertyKey]) : undefined;
    if (key && (externalCounts.get(key) ?? 0) > 1) {
      property.issues.push({ code: "DUPLICATE_AGENCY_SOURCE_ID", property: "source_record_id", message: "Duplicate agency source_record_id inside the same source namespace." });
      property.readiness = "QUARANTINED";
    }
  }

  const issues = [...complexes.flatMap(complex => complex.issues), ...properties.flatMap(property => property.issues)];
  return {
    properties,
    complexes,
    issues,
    snapshotConsistency: "UNVERIFIED",
    queueEligible: false,
    blockers: [
      "NOTION_SNAPSHOT_CONSISTENCY_UNVERIFIED",
      "CANONICAL_PROPERTY_IDENTITY_NOT_RECONCILED",
      "AGENCY_RELATIONSHIP_NOT_VERIFIED",
      "BACKEND_REVIEWED_PASSPORT_AND_PKP_NOT_CHECKED",
    ],
    readiness: issues.length ? "QUARANTINED" : "PREVIEW_ONLY",
  };
}


/**
 * Converts a mapped Notion property into the exact four-part lookup key used by
 * the approved identity registry. Quarantined rows cannot even be submitted as
 * mapping candidates. This does not approve the mapping or verify agency rights.
 */
export function toNotionPropertyIdentityReference(
  property: NotionMappedProperty,
): PropertyIdentityReference | undefined {
  if (property.readiness === "QUARANTINED"
      || !property.sourceRecordId.trim()
      || !property.sourceNamespace?.trim()
      || !property.externalPropertyKey?.trim()) return undefined;
  return {
    sourceKey: property.technicalNamespace,
    sourceRecordId: property.sourceRecordId,
    sourceNamespace: property.sourceNamespace,
    externalPropertyKey: property.externalPropertyKey,
  };
}
