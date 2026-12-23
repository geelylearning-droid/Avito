import {
  parseAvitoAutoloadCategoryFields,
  parseAvitoAutoloadCategoryTree,
  resolveAvitoAutoloadCategorySlug,
  type AvitoAutoloadCategory,
  type AvitoAutoloadCategoryFields,
} from "./autoload-category-schema.js";
import type { AvitoMcpReadClient } from "./mcp-read-client.js";

/** Read-only category metadata adapter backed by the reference MCP tools. */
export class AvitoMcpAutoloadSchemaSource {
  constructor(private readonly avito: Pick<AvitoMcpReadClient, "autoloadCategoryTree" | "autoloadCategoryFields">) {}

  async autoloadCategoryTree(): Promise<AvitoAutoloadCategory[]> {
    return parseAvitoAutoloadCategoryTree(await this.avito.autoloadCategoryTree());
  }

  async autoloadCategoryFields(nodeSlug: string): Promise<AvitoAutoloadCategoryFields> {
    const normalized = nodeSlug.trim();
    if (!normalized || normalized.length > 200) {
      throw new Error("Avito Autoload category slug must be a non-empty string of at most 200 characters");
    }
    return parseAvitoAutoloadCategoryFields(
      await this.avito.autoloadCategoryFields(normalized),
      normalized,
    );
  }

  async autoloadCategoryFieldsByPath(
    exactPath: readonly string[],
  ): Promise<AvitoAutoloadCategoryFields> {
    const categories = await this.autoloadCategoryTree();
    const slug = resolveAvitoAutoloadCategorySlug(categories, exactPath);
    return this.autoloadCategoryFields(slug);
  }
}
