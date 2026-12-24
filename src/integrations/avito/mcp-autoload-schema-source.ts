import {
  parseAvitoAutoloadCategoryFields,
  parseAvitoAutoloadCategoryTree,
  resolveAvitoAutoloadCategorySlug,
  type AvitoAutoloadCategory,
  type AvitoAutoloadCategoryFields,
} from "./autoload-category-schema.js";
import type { AvitoMcpReadClient } from "./mcp-read-client.js";

export interface AvitoMcpAutoloadSchemaSourceOptions {
  treeTtlMs?: number;
  now?: () => number;
}

/** Read-only category metadata adapter backed by the reference MCP tools. */
export class AvitoMcpAutoloadSchemaSource {
  private readonly treeTtlMs: number;
  private readonly now: () => number;
  private cachedTree?: { expiresAt: number; categories: AvitoAutoloadCategory[] };
  private treeRequest?: Promise<AvitoAutoloadCategory[]>;

  constructor(
    private readonly avito: Pick<AvitoMcpReadClient, "autoloadCategoryTree" | "autoloadCategoryFields">,
    options: AvitoMcpAutoloadSchemaSourceOptions = {},
  ) {
    this.treeTtlMs = options.treeTtlMs ?? 6 * 60 * 60 * 1000;
    this.now = options.now ?? Date.now;
    if (!Number.isSafeInteger(this.treeTtlMs) || this.treeTtlMs < 1_000 || this.treeTtlMs > 24 * 60 * 60 * 1000) {
      throw new Error("Avito Autoload category tree cache TTL must be between 1000 and 86400000 ms");
    }
  }

  async autoloadCategoryTree(): Promise<AvitoAutoloadCategory[]> {
    const now = this.now();
    if (this.cachedTree && this.cachedTree.expiresAt > now) {
      return this.cachedTree.categories;
    }
    if (this.treeRequest) return this.treeRequest;

    const request = this.avito.autoloadCategoryTree()
      .then((value) => {
        const categories = parseAvitoAutoloadCategoryTree(value);
        this.cachedTree = { expiresAt: this.now() + this.treeTtlMs, categories };
        return categories;
      })
      .finally(() => {
        if (this.treeRequest === request) this.treeRequest = undefined;
      });
    this.treeRequest = request;
    return request;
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
