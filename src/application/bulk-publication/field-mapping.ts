import { createHash } from "node:crypto";

/** Stable canonical vocabulary shared by bulk import and the existing property passport. */
export const BULK_PROPERTY_FIELDS = [
  "city", "district", "complex", "address", "rooms", "area", "kitchenArea",
  "price", "floor", "floorsTotal", "features", "transport", "windowOrientation",
] as const;

export type BulkPropertyField = typeof BULK_PROPERTY_FIELDS[number];

export interface BulkFieldMappingRule {
  sourceColumn: string;
  targetField: BulkPropertyField;
  required?: boolean;
}

export interface VersionedBulkFieldMapping {
  id: string;
  version: number;
  name: string;
  rules: readonly BulkFieldMappingRule[];
}

export interface MappedFieldValue {
  value: string;
  provenance: {
    sourceColumn: string;
    rawValue: string;
    mappingId: string;
    mappingVersion: number;
  };
}

export interface BulkFieldMappingIssue {
  code: "SOURCE_COLUMN_MISSING" | "REQUIRED_VALUE_MISSING" | "INVALID_VALUE" | "AMBIGUOUS_SOURCE";
  sourceColumn: string;
  targetField: BulkPropertyField;
  message: string;
}

export interface BulkMappedRow {
  mappingId: string;
  mappingVersion: number;
  mappingFingerprint: string;
  fields: Partial<Record<BulkPropertyField, MappedFieldValue>>;
  issues: readonly BulkFieldMappingIssue[];
  readyForPassportReview: boolean;
}

const FIELD_SET = new Set<string>(BULK_PROPERTY_FIELDS);

function normalizeColumn(value: string): string {
  return value.trim().toLocaleLowerCase("ru").replace(/\s+/g, " ");
}

function canonicalize(field: BulkPropertyField, raw: string): string | undefined {
  const value = raw.trim().replace(/\u00a0/g, " ").replace(/\s+/g, " ");
  if (!value) return undefined;

  if (field === "rooms") {
    const match = /^(\d{1,2})$/.exec(value);
    return match?.[1];
  }
  if (field === "area" || field === "kitchenArea") {
    const match = /^(\d{1,3}(?:[.,]\d{1,2})?)(?:\s*(?:м²|м2|кв\.?\s*м))?$/i.exec(value);
    return match?.[1]?.replace(",", ".");
  }
  if (field === "price") {
    const match = /^(\d[\d\s]*)\s*(?:руб\.?|₽)?$/i.exec(value);
    return match?.[1]?.replace(/\s/g, "");
  }
  if (field === "floor") {
    const match = /^(\d{1,2})(?:\s*(?:из|\/)\s*\d{1,3})?$/.exec(value);
    return match?.[1];
  }
  if (field === "floorsTotal") return /^\d{1,3}$/.test(value) ? value : undefined;
  return value;
}

/**
 * Validate a versioned, explicit mapping. No fuzzy header matching or inferred property facts.
 * Persist the returned mapping fingerprint with every mapped row so later mapping edits
 * cannot silently reinterpret an existing batch.
 */
export function validateBulkFieldMapping(mapping: VersionedBulkFieldMapping): string {
  if (!mapping.id.trim() || mapping.id.length > 120) throw new Error("Mapping id must contain 1–120 characters.");
  if (!Number.isInteger(mapping.version) || mapping.version < 1) throw new Error("Mapping version must be a positive integer.");
  if (!mapping.name.trim() || mapping.name.length > 160) throw new Error("Mapping name must contain 1–160 characters.");
  if (!Array.isArray(mapping.rules) || mapping.rules.length < 1 || mapping.rules.length > BULK_PROPERTY_FIELDS.length) {
    throw new Error("Mapping must contain between 1 and 13 rules.");
  }

  const sources = new Set<string>();
  const targets = new Set<string>();
  for (const rule of mapping.rules) {
    if (!rule.sourceColumn.trim() || rule.sourceColumn.length > 128) throw new Error("Source column must contain 1–128 characters.");
    const source = normalizeColumn(rule.sourceColumn);
    if (sources.has(source)) throw new Error(`Duplicate source column mapping: ${rule.sourceColumn}`);
    sources.add(source);
    if (!FIELD_SET.has(rule.targetField)) throw new Error(`Unsupported property field: ${String(rule.targetField)}`);
    if (targets.has(rule.targetField)) throw new Error(`Property field is mapped more than once: ${rule.targetField}`);
    targets.add(rule.targetField);
    if (rule.required !== undefined && typeof rule.required !== "boolean") throw new Error("Rule required flag must be boolean.");
  }

  const canonical = {
    id: mapping.id.trim(),
    version: mapping.version,
    name: mapping.name.trim(),
    rules: [...mapping.rules]
      .map(rule => ({ sourceColumn: rule.sourceColumn.trim(), targetField: rule.targetField, required: rule.required === true }))
      .sort((a, b) => a.sourceColumn.localeCompare(b.sourceColumn, "en")),
  };
  return createHash("sha256").update(JSON.stringify(canonical), "utf8").digest("hex");
}

/** Map one imported row without writing to the property catalogue or confirming any facts. */
export function mapBulkPropertyRow(
  headers: readonly string[],
  values: Readonly<Record<string, string>>,
  mapping: VersionedBulkFieldMapping,
): BulkMappedRow {
  const fingerprint = validateBulkFieldMapping(mapping);
  const headerByNormalized = new Map<string, string>();
  for (const header of headers) {
    const key = normalizeColumn(header);
    if (headerByNormalized.has(key)) throw new Error(`Ambiguous imported headers: ${header}`);
    headerByNormalized.set(key, header);
  }

  const fields: Partial<Record<BulkPropertyField, MappedFieldValue>> = {};
  const issues: BulkFieldMappingIssue[] = [];
  for (const rule of mapping.rules) {
    const actualHeader = headerByNormalized.get(normalizeColumn(rule.sourceColumn));
    if (!actualHeader) {
      issues.push({
        code: "SOURCE_COLUMN_MISSING",
        sourceColumn: rule.sourceColumn,
        targetField: rule.targetField,
        message: `В файле отсутствует колонка «${rule.sourceColumn}».`,
      });
      continue;
    }
    const rawValue = values[actualHeader] ?? "";
    const normalized = canonicalize(rule.targetField, rawValue);
    if (normalized === undefined) {
      if (rule.required) issues.push({
        code: rawValue.trim() ? "INVALID_VALUE" : "REQUIRED_VALUE_MISSING",
        sourceColumn: rule.sourceColumn,
        targetField: rule.targetField,
        message: rawValue.trim()
          ? `Значение колонки «${rule.sourceColumn}» нельзя безопасно преобразовать в поле «${rule.targetField}».`
          : `Не заполнено обязательное поле «${rule.sourceColumn}».`,
      });
      continue;
    }
    fields[rule.targetField] = {
      value: normalized,
      provenance: {
        sourceColumn: actualHeader,
        rawValue,
        mappingId: mapping.id,
        mappingVersion: mapping.version,
      },
    };
  }

  return {
    mappingId: mapping.id,
    mappingVersion: mapping.version,
    mappingFingerprint: fingerprint,
    fields,
    issues,
    readyForPassportReview: issues.length === 0,
  };
}
