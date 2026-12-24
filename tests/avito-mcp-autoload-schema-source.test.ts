import test from "node:test";
import assert from "node:assert/strict";
import { AvitoMcpAutoloadSchemaSource } from "../src/integrations/avito/mcp-autoload-schema-source.js";
import type { AvitoMcpReadClient } from "../src/integrations/avito/mcp-read-client.js";

test("Avito MCP Autoload adapter parses read-facade data and resolves an exact category path", async () => {
  const calls: string[] = [];
  const client = {
    autoloadCategoryTree: async () => {
      calls.push("tree");
      return { categories: [{
        name: "Недвижимость",
        slug: "realty",
        nested: [{ flats: [{
          name: "Квартиры",
          slug: "flats",
          nested: [{ newbuilds: [{ name: "Новостройки", slug: "newbuilds" }] }],
        }] }],
      }] };
    },
    autoloadCategoryFields: async (slug: string) => {
      calls.push("fields:" + slug);
      return {
        node: { name: "Новостройки", slug },
        fields: [{ tag: "Rooms", feed_format: ["xml"], content: [{ required: true }] }],
      };
    },
  } as unknown as AvitoMcpReadClient;
  const source = new AvitoMcpAutoloadSchemaSource(client);
  const fields = await source.autoloadCategoryFieldsByPath(["Недвижимость", "Квартиры", "Новостройки"]);
  assert.equal(fields.node.slug, "newbuilds");
  assert.equal(fields.fields[0]?.tag, "Rooms");
  assert.deepEqual(calls, ["tree", "fields:newbuilds"]);
});

test("Avito MCP Autoload adapter fails closed on unknown paths without fetching guessed fields", async () => {
  let fieldCalls = 0;
  const client = {
    autoloadCategoryTree: async () => ({ categories: [{ name: "Недвижимость", slug: "realty" }] }),
    autoloadCategoryFields: async () => { fieldCalls += 1; return { node: {}, fields: [] }; },
  } as unknown as AvitoMcpReadClient;
  const source = new AvitoMcpAutoloadSchemaSource(client);
  await assert.rejects(
    source.autoloadCategoryFieldsByPath(["Недвижимость", "Квартиры"]),
    /category path/,
  );
  assert.equal(fieldCalls, 0);
});

test("Avito MCP Autoload category tree cache coalesces concurrent reads and expires after its TTL", async () => {
  let now = 1_000;
  let treeCalls = 0;
  const client = {
    async autoloadCategoryTree() {
      treeCalls += 1;
      return { categories: [{ name: "Недвижимость", slug: "realty" }] };
    },
    async autoloadCategoryFields() {
      return { node: { name: "Недвижимость", slug: "realty" }, fields: [] };
    },
  } as unknown as AvitoMcpReadClient;
  const source = new AvitoMcpAutoloadSchemaSource(client, { treeTtlMs: 1_000, now: () => now });

  const [first, concurrent] = await Promise.all([
    source.autoloadCategoryTree(),
    source.autoloadCategoryTree(),
  ]);
  assert.equal(treeCalls, 1);
  assert.deepEqual(concurrent, first);
  await source.autoloadCategoryTree();
  assert.equal(treeCalls, 1);

  now += 1_001;
  await source.autoloadCategoryTree();
  assert.equal(treeCalls, 2);
});
