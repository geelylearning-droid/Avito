import { loadAvitoConfig } from "../src/integrations/avito/config.js";
import { AvitoReadOnlyApi } from "../src/integrations/avito/read-only-api.js";

function readExactCategoryPath(value: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("AVITO_AUTOLOAD_CATEGORY_PATH must contain valid JSON.");
  }
  if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > 10 ||
      parsed.some((part) => typeof part !== "string" || !part.trim() || part.length > 120)) {
    throw new Error("Category path must be an array of 1–10 non-empty names (max 120 characters each).");
  }
  return parsed.map((part: string) => part.trim());
}

async function main(): Promise<void> {
  const api = new AvitoReadOnlyApi(loadAvitoConfig());
  const rawPath = process.env.AVITO_AUTOLOAD_CATEGORY_PATH?.trim();

  if (!rawPath) {
    const categories = await api.autoloadCategoryTree();
    const simplify = (nodes: readonly (typeof categories)[number][]): unknown[] => nodes.map((node) => ({
      name: node.name,
      ...(node.slug ? { slug: node.slug } : {}),
      children: simplify(node.children),
    }));
    process.stdout.write(JSON.stringify({
      status: "CATEGORY_TREE",
      readOnly: true,
      note: "Choose the exact breadcrumb path for new-build apartment sale, then rerun with AVITO_AUTOLOAD_CATEGORY_PATH as a JSON array.",
      categories: simplify(categories),
    }, null, 2) + "\n");
    return;
  }

  const categoryPath = readExactCategoryPath(rawPath);
  const schema = await api.autoloadCategoryFieldsByPath(categoryPath);
  const candidates: Array<{ tag: string; label?: string; url: string }> = [];

  const visit = (fields: typeof schema.fields): void => {
    for (const field of fields) {
      for (const rule of field.content) {
        if (typeof rule.valuesLinkJson === "string" && rule.valuesLinkJson.trim()) {
          candidates.push({
            tag: field.tag,
            ...(field.label ? { label: field.label } : {}),
            url: rule.valuesLinkJson,
          });
        }
      }
      visit(field.children);
    }
  };
  visit(schema.fields);

  const uniqueCandidates = [...new Map(candidates.map((item) => [item.url, item])).values()];
  if (!uniqueCandidates.length) {
    process.stdout.write(JSON.stringify({
      status: "NO_JSON_CATALOG",
      readOnly: true,
      categoryPath,
      category: schema.node.name,
      note: "The selected category has no external JSON value catalog; no further request was made.",
    }, null, 2) + "\n");
    return;
  }

  const selected = uniqueCandidates[0]!;
  const catalog = await api.autoloadJsonCatalog(selected.url);
  process.stdout.write(JSON.stringify({
    status: "AVAILABLE",
    readOnly: true,
    categoryPath,
    category: schema.node.name,
    field: { tag: selected.tag, ...(selected.label ? { label: selected.label } : {}) },
    catalogUrlPath: new URL(selected.url).pathname,
    catalog,
    additionalCatalogsAvailable: Math.max(0, uniqueCandidates.length - 1),
    note: "One real JSON catalog was read. No listing, profile, feed, or publication operation was performed.",
  }, null, 2) + "\n");
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown diagnostic error.";
  process.stderr.write("Avito Autoload catalog diagnostic failed: " + message + "\n");
  process.exitCode = 1;
});
