import { AvitoIntegrationError } from "./types.js";

export interface AvitoAutoloadCategory {
  name: string;
  slug?: string;
  children: readonly AvitoAutoloadCategory[];
  raw: Readonly<Record<string, unknown>>;
}

export interface AvitoAutoloadFieldContent {
  fieldType?: "input" | "select" | "checkbox";
  dataType?: "string" | "integer" | "float";
  required?: boolean;
  requiredByDependency?: boolean;
  values: readonly Readonly<Record<string, unknown>>[];
  dependencies: readonly Readonly<Record<string, unknown>>[];
  raw: Readonly<Record<string, unknown>>;
}

export interface AvitoAutoloadField {
  tag: string;
  label?: string;
  description?: string;
  feedFormats: readonly string[];
  content: readonly AvitoAutoloadFieldContent[];
  children: readonly Readonly<Record<string, unknown>>[];
  raw: Readonly<Record<string, unknown>>;
}

export interface AvitoAutoloadCategoryFields {
  node: { name: string; slug: string };
  fields: readonly AvitoAutoloadField[];
  alert?: Readonly<Record<string, unknown>>;
  raw: Readonly<Record<string, unknown>>;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function fail(message: string): never {
  throw new AvitoIntegrationError(message, "CONTRACT");
}

/**
 * The official Swagger describes nested category nodes as arrays of maps.
 * Accept both direct node arrays and map-wrapped arrays, but never invent a
 * missing category slug.
 */
function parseCategoryNodes(value: unknown, depth = 0): AvitoAutoloadCategory[] {
  if (depth > 20) fail("Avito Autoload category tree exceeds maximum nesting depth");
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) {
    return value.flatMap((entry) => {
      const node = asRecord(entry);
      if (!node || typeof node.name !== "string" || !node.name.trim()) {
        return parseCategoryNodes(entry, depth + 1);
      }
      const slug = typeof node.slug === "string" && node.slug.trim() ? node.slug.trim() : undefined;
      return [{
        name: node.name.trim(),
        ...(slug ? { slug } : {}),
        children: parseCategoryNodes(node.nested, depth + 1),
        raw: Object.freeze({ ...node }),
      }];
    });
  }
  const record = asRecord(value);
  if (!record) fail("Invalid Avito Autoload category tree structure");
  if (typeof record.name === "string" && record.name.trim()) {
    const slug = typeof record.slug === "string" && record.slug.trim() ? record.slug.trim() : undefined;
    return [{
      name: record.name.trim(),
      ...(slug ? { slug } : {}),
      children: parseCategoryNodes(record.nested, depth + 1),
      raw: Object.freeze({ ...record }),
    }];
  }
  return Object.values(record).flatMap((nested) => parseCategoryNodes(nested, depth + 1));
}

export function parseAvitoAutoloadCategoryTree(value: unknown): AvitoAutoloadCategory[] {
  const root = asRecord(value);
  if (!root || !Array.isArray(root.categories)) {
    return fail("Invalid Avito Autoload category tree response");
  }
  return parseCategoryNodes(root.categories);
}

function parseFieldContent(value: unknown, tag: string): AvitoAutoloadFieldContent {
  const raw = asRecord(value);
  if (!raw) return fail("Invalid content rules for Avito Autoload field " + tag);
  const fieldType = raw.field_type;
  const dataType = raw.data_type;
  if (fieldType !== undefined && !["input", "select", "checkbox"].includes(String(fieldType))) {
    return fail("Unknown field_type for Avito Autoload field " + tag);
  }
  if (dataType !== undefined && !["string", "integer", "float"].includes(String(dataType))) {
    return fail("Unknown data_type for Avito Autoload field " + tag);
  }
  if (raw.required !== undefined && typeof raw.required !== "boolean") {
    return fail("Invalid required flag for Avito Autoload field " + tag);
  }
  if (raw.required_by_dependency !== undefined && typeof raw.required_by_dependency !== "boolean") {
    return fail("Invalid dependency-required flag for Avito Autoload field " + tag);
  }
  const values = raw.values === undefined ? [] : raw.values;
  const dependencies = raw.dependencies === undefined ? [] : raw.dependencies;
  if (!Array.isArray(values) || !Array.isArray(dependencies)) {
    return fail("Invalid values or dependencies for Avito Autoload field " + tag);
  }
  return {
    ...(fieldType ? { fieldType: fieldType as AvitoAutoloadFieldContent["fieldType"] } : {}),
    ...(dataType ? { dataType: dataType as AvitoAutoloadFieldContent["dataType"] } : {}),
    ...(typeof raw.required === "boolean" ? { required: raw.required } : {}),
    ...(typeof raw.required_by_dependency === "boolean" ? { requiredByDependency: raw.required_by_dependency } : {}),
    values: values.filter((item): item is Record<string, unknown> => !!asRecord(item)).map((item) => Object.freeze({ ...item })),
    dependencies: dependencies.filter((item): item is Record<string, unknown> => !!asRecord(item)).map((item) => Object.freeze({ ...item })),
    raw: Object.freeze({ ...raw }),
  };
}

export function parseAvitoAutoloadCategoryFields(value: unknown, requestedSlug: string): AvitoAutoloadCategoryFields {
  const root = asRecord(value);
  const node = asRecord(root?.node);
  if (!root || !node || typeof node.name !== "string" || typeof node.slug !== "string" ||
      node.slug !== requestedSlug || !Array.isArray(root.fields)) {
    return fail("Invalid Avito Autoload category fields response");
  }
  const fields = root.fields.map((entry): AvitoAutoloadField => {
    const field = asRecord(entry);
    if (!field || typeof field.tag !== "string" || !field.tag.trim()) {
      return fail("Avito Autoload category field is missing its XML tag");
    }
    const feedFormats = field.feed_format === undefined ? [] : field.feed_format;
    const content = field.content === undefined ? [] : field.content;
    const children = field.children === undefined ? [] : field.children;
    if (!Array.isArray(feedFormats) || feedFormats.some((format) => typeof format !== "string") ||
        !Array.isArray(content) || !Array.isArray(children)) {
      return fail("Invalid format/content/children metadata for Avito Autoload field " + field.tag);
    }
    return {
      tag: field.tag.trim(),
      ...(typeof field.label === "string" ? { label: field.label } : {}),
      ...(typeof field.descriptions === "string" ? { description: field.descriptions } : {}),
      feedFormats: [...feedFormats] as string[],
      content: content.map((rule) => parseFieldContent(rule, field.tag as string)),
      children: children.filter((child): child is Record<string, unknown> => !!asRecord(child)).map((child) => Object.freeze({ ...child })),
      raw: Object.freeze({ ...field }),
    };
  });
  const alert = asRecord(root.alert);
  return {
    node: { name: node.name, slug: node.slug },
    fields,
    ...(alert ? { alert: Object.freeze({ ...alert }) } : {}),
    raw: Object.freeze({ ...root }),
  };
}
