import {
  parseAvitoAutoloadCategoryFields,
  parseAvitoAutoloadCategoryTree,
  resolveAvitoAutoloadCategorySlug,
  type AvitoAutoloadCategory,
  type AvitoAutoloadCategoryFields,
} from "./autoload-category-schema.js";
import type { AvitoMcpSidecar } from "./mcp-sidecar.js";

/** Read-only category metadata adapter backed by the reference MCP tools. */
export class AvitoMcpAutoloadSchemaSource {
  constructor(private readonly sidecar: Pick<AvitoMcpSidecar, "callReadTool">) {}

  async autoloadCategoryTree(): Promise<AvitoAutoloadCategory[]> {
    const result = await this.sidecar.callReadTool("autoload_user_docs_tree");
    return parseAvitoAutoloadCategoryTree(result.structuredContent);
  }

  async autoloadCategoryFields(nodeSlug: string): Promise<AvitoAutoloadCategoryFields> {
    const normalized = nodeSlug.trim();
    if (!normalized || normalized.length > 200) {
      throw new Error("Avito Autoload category slug must be a non-empty string of at most 200 characters");
    }
    const result = await this.sidecar.callReadTool("autoload_user_docs_node_fields", {
      node_slug: normalized,
    });
    return parseAvitoAutoloadCategoryFields(result.structuredContent, normalized);
  }

  async autoloadCategoryFieldsByPath(
    exactPath: readonly string[],
  ): Promise<AvitoAutoloadCategoryFields> {
    const categories = await this.autoloadCategoryTree();
    const slug = resolveAvitoAutoloadCategorySlug(categories, exactPath);
    return this.autoloadCategoryFields(slug);
  }
}
