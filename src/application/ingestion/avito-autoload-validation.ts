import type {
  AvitoAutoloadField,
  AvitoAutoloadFieldContent,
} from "../../integrations/avito/autoload-category-schema.js";

export interface AvitoAutoloadValidationIssue {
  code: string;
  tag: string;
  message: string;
}

export interface AvitoAutoloadRecordValidation {
  valid: boolean;
  complete: boolean;
  errors: AvitoAutoloadValidationIssue[];
  warnings: AvitoAutoloadValidationIssue[];
}

export interface ActiveRule {
  content: AvitoAutoloadFieldContent;
  hidden: boolean;
  required: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === "" ||
    (Array.isArray(value) && value.length === 0);
}

function dependencyPairMatches(pair: Readonly<Record<string, unknown>>, values: Readonly<Record<string, unknown>>): boolean {
  const sourceTag = pair.source_field_tag;
  if (typeof sourceTag !== "string" || !sourceTag) return false;
  const sourceValue = values[sourceTag];
  const clause = pair.clause;
  if (clause === "filled") return !isEmpty(sourceValue);
  if (clause === "empty") return isEmpty(sourceValue);
  if (clause === "value") {
    const expected = Array.isArray(pair.values)
      ? pair.values.filter((value): value is string => typeof value === "string")
      : [];
    if (!expected.length || isEmpty(sourceValue)) return false;
    const actual = Array.isArray(sourceValue) ? sourceValue.map(String) : [String(sourceValue)];
    return actual.some((value) => expected.includes(value));
  }
  return false;
}

function dependencyMatches(dependency: Readonly<Record<string, unknown>>, values: Readonly<Record<string, unknown>>): boolean {
  const pairs = Array.isArray(dependency.pairs)
    ? dependency.pairs.filter(isRecord)
    : [];
  if (!pairs.length) return false;
  const matches = pairs.map((pair) => dependencyPairMatches(pair, values));
  return dependency.clause === "or" ? matches.some(Boolean) : matches.every(Boolean);
}

export function resolveAvitoAutoloadXmlFieldRule(field: AvitoAutoloadField, values: Readonly<Record<string, unknown>>): {
  rule?: ActiveRule;
  ambiguous: boolean;
  dependencyConflict: boolean;
} {
  const matching: ActiveRule[] = [];
  let dependencyConflict = false;
  for (const content of field.content) {
    const dependencies = content.dependencies;
    if (!dependencies.length) {
      matching.push({ content, hidden: false, required: content.required === true });
      continue;
    }
    const satisfied = dependencies.filter((dependency) => dependencyMatches(dependency, values));
    if (!satisfied.length) continue;
    const actions = new Set(satisfied.map((dependency) => dependency.action).filter((action) => typeof action === "string"));
    const hidden = actions.has("hidden");
    const required = content.required === true || actions.has("required");
    if (hidden && (required || actions.has("visible"))) dependencyConflict = true;
    matching.push({ content, hidden, required });
  }
  return {
    ...(matching.length === 1 ? { rule: matching[0] } : {}),
    ambiguous: matching.length > 1,
    dependencyConflict,
  };
}

function numericValue(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "string" || !value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function validateScalar(
  field: AvitoAutoloadField,
  rule: AvitoAutoloadFieldContent,
  value: unknown,
  errors: AvitoAutoloadValidationIssue[],
  warnings: AvitoAutoloadValidationIssue[],
): void {
  const fail = (code: string, message: string) => errors.push({ code, tag: field.tag, message });
  const values = field.tag;
  if (rule.fieldType === "checkbox") {
    const selected = Array.isArray(value) ? value : [value];
    if (selected.some((item) => typeof item !== "string" && typeof item !== "number")) {
      fail("FIELD_VALUE_TYPE", `${values} must contain text or numeric selections`);
      return;
    }
    if (rule.dataType === "string" && selected.some((item) => typeof item !== "string")) {
      fail("FIELD_VALUE_TYPE", `${values} selections must be strings`);
      return;
    }
    if (rule.dataType === "integer" && selected.some((item) => !Number.isSafeInteger(numericValue(item)))) {
      fail("FIELD_VALUE_TYPE", `${values} selections must be integers`);
      return;
    }
    if (rule.dataType === "float" && selected.some((item) => numericValue(item) === undefined)) {
      fail("FIELD_VALUE_TYPE", `${values} selections must be numbers`);
      return;
    }
    validateAllowedValues(field, rule, selected, errors, warnings);
    return;
  }

  if (rule.dataType === "string") {
    if (typeof value !== "string") {
      fail("FIELD_VALUE_TYPE", `${values} must be a string`);
      return;
    }
    validateRange(field, rule, value.length, value.length, errors);
  } else {
    const number = numericValue(value);
    if (number === undefined) {
      fail("FIELD_VALUE_TYPE", `${values} must be a valid ${rule.dataType ?? "number"}`);
      return;
    }
    if (rule.dataType === "integer" && !Number.isSafeInteger(number)) {
      fail("FIELD_VALUE_TYPE", `${values} must be an integer`);
      return;
    }
    validateRange(field, rule, number, number, errors);
  }
  validateAllowedValues(field, rule, [value], errors, warnings);
}

function validateRange(
  field: AvitoAutoloadField,
  rule: AvitoAutoloadFieldContent,
  numeric: number,
  stringLength: number,
  errors: AvitoAutoloadValidationIssue[],
): void {
  const min = rule.valuesRange?.min;
  const max = rule.valuesRange?.max;
  if (typeof min === "number" && (rule.dataType === "string" ? stringLength < min : numeric < min)) {
    errors.push({ code: "FIELD_VALUE_BELOW_MINIMUM", tag: field.tag, message: `${field.tag} is below its allowed minimum` });
  }
  if (typeof max === "number" && (rule.dataType === "string" ? stringLength > max : numeric > max)) {
    errors.push({ code: "FIELD_VALUE_ABOVE_MAXIMUM", tag: field.tag, message: `${field.tag} exceeds its allowed maximum` });
  }
}

function validateAllowedValues(
  field: AvitoAutoloadField,
  rule: AvitoAutoloadFieldContent,
  selected: readonly unknown[],
  errors: AvitoAutoloadValidationIssue[],
  warnings: AvitoAutoloadValidationIssue[],
): void {
  if (rule.fieldType !== "select" && rule.fieldType !== "checkbox") return;
  const allowed = rule.values
    .map((item) => item.value)
    .filter((value): value is string => typeof value === "string");
  if (!allowed.length) {
    if (rule.valuesLinkJson || rule.valuesLinkXml || rule.isCatalog) {
      warnings.push({
        code: "FIELD_CATALOG_NOT_RESOLVED",
        tag: field.tag,
        message: `Allowed values for ${field.tag} are supplied by an external catalog and were not checked`,
      });
    }
    return;
  }
  for (const value of selected) {
    if (!allowed.includes(String(value))) {
      errors.push({
        code: "FIELD_VALUE_NOT_ALLOWED",
        tag: field.tag,
        message: `${field.tag} contains a value outside the Avito category dictionary`,
      });
    }
  }
}

export function flattenAvitoAutoloadXmlFields(fields: readonly AvitoAutoloadField[]): AvitoAutoloadField[] {
  return fields.flatMap((field) => [
    ...(field.feedFormats.includes("xml") ? [field] : []),
    ...flattenAvitoAutoloadXmlFields(field.children),
  ]);
}

/**
 * Validates one XML-feed record against the exact category schema returned by
 * Avito Autoload. It does not invent defaults or fetch external value catalogs.
 */
export function validateAvitoAutoloadXmlRecord(
  fields: readonly AvitoAutoloadField[],
  values: Readonly<Record<string, unknown>>,
): AvitoAutoloadRecordValidation {
  const errors: AvitoAutoloadValidationIssue[] = [];
  const warnings: AvitoAutoloadValidationIssue[] = [];
  const xmlFields = flattenAvitoAutoloadXmlFields(fields);
  const byTag = new Map<string, AvitoAutoloadField>();
  for (const field of xmlFields) {
    if (byTag.has(field.tag)) {
      errors.push({ code: "DUPLICATE_SCHEMA_TAG", tag: field.tag, message: `Avito schema contains duplicate XML tag ${field.tag}` });
    } else {
      byTag.set(field.tag, field);
    }
  }

  const builtInTags=new Set(["Id","Category","Images"]);
  for (const [tag, value] of Object.entries(values)) {
    if (!byTag.has(tag) && !builtInTags.has(tag) && !isEmpty(value)) {
      warnings.push({ code: "UNKNOWN_FIELD_IGNORED", tag, message: `Field ${tag} is not present in the selected Avito XML category schema` });
    }
  }

  for (const field of byTag.values()) {
    const value = values[field.tag];
    const state = resolveAvitoAutoloadXmlFieldRule(field, values);
    if (state.ambiguous) {
      errors.push({ code: "FIELD_RULE_AMBIGUOUS", tag: field.tag, message: `More than one Avito rule applies to ${field.tag}` });
      continue;
    }
    if (state.dependencyConflict) {
      errors.push({ code: "FIELD_DEPENDENCY_CONFLICT", tag: field.tag, message: `Avito dependency actions conflict for ${field.tag}` });
      continue;
    }
    const active = state.rule;
    if (active) {
      for (const warning of active.content.warnings) {
        const title=typeof warning.title==="string"?warning.title:"Avito field warning";
        const detail=typeof warning.content==="string"?warning.content:"";
        warnings.push({
          code:"AVITO_FIELD_WARNING",
          tag:field.tag,
          message:detail?title+": "+detail:title,
        });
      }
    }
    if (!active || active.hidden) {
      if (!isEmpty(value)) {
        errors.push({ code: "FIELD_NOT_AVAILABLE", tag: field.tag, message: `${field.tag} is not available for the supplied category selections` });
      }
      continue;
    }
    if (active.required && isEmpty(value)) {
      errors.push({ code: "REQUIRED_FIELD_MISSING", tag: field.tag, message: `${field.tag} is required for the supplied category selections` });
      continue;
    }
    if (field.tag==="Images") {
      const images=Array.isArray(value)?value:[value];
      for(const image of images) {
        if(typeof image!=="string") {
          errors.push({code:"IMAGE_URL_INVALID",tag:field.tag,message:"Images must contain direct HTTP(S) image URLs"});
          continue;
        }
        try {
          const parsed=new URL(image);
          if((parsed.protocol!=="http:"&&parsed.protocol!=="https:")||!parsed.hostname||parsed.username||parsed.password) {
            errors.push({code:"IMAGE_URL_INVALID",tag:field.tag,message:"Images must contain direct HTTP(S) image URLs"});
          }
        } catch {
          errors.push({code:"IMAGE_URL_INVALID",tag:field.tag,message:"Images must contain direct HTTP(S) image URLs"});
        }
      }
      continue;
    }
    if (!isEmpty(value)) validateScalar(field, active.content, value, errors, warnings);
  }

  return { valid: errors.length === 0, complete: errors.length === 0 && warnings.length === 0, errors, warnings };
}
