import test from "node:test";
import assert from "node:assert/strict";
import { startAvitoMcpReadRuntime } from "../src/integrations/avito/mcp-read-runtime.js";

test("Avito MCP runtime stays disabled when credentials are absent", async () => {
  assert.equal(await startAvitoMcpReadRuntime({}), undefined);
});

test("Avito MCP runtime requires both credentials and a numeric profile id", async () => {
  await assert.rejects(
    startAvitoMcpReadRuntime({ AVITO_CLIENT_ID: "client-only" }),
    /must be configured together/,
  );
  await assert.rejects(
    startAvitoMcpReadRuntime({ AVITO_CLIENT_ID: "client", AVITO_CLIENT_SECRET: "secret" }),
    /positive numeric Avito profile id/,
  );
  await assert.rejects(
    startAvitoMcpReadRuntime({
      AVITO_CLIENT_ID: "client",
      AVITO_CLIENT_SECRET: "secret",
      AVITO_PROFILE_ID: "not-a-number",
    }),
    /positive numeric Avito profile id/,
  );
});

test("Avito MCP runtime validates its request timeout before spawning a process", async () => {
  await assert.rejects(
    startAvitoMcpReadRuntime({
      AVITO_CLIENT_ID: "client",
      AVITO_CLIENT_SECRET: "secret",
      AVITO_PROFILE_ID: "77",
      AVITO_MCP_REQUEST_TIMEOUT_MS: "50",
    }),
    /AVITO_MCP_REQUEST_TIMEOUT_MS/,
  );
});


test("Avito MCP runtime validates only the capabilities required by the calling workflow", async () => {
  const { assertAvitoMcpReadToolsAvailable } = await import("../src/integrations/avito/mcp-read-runtime.js");
  assert.doesNotThrow(() => assertAvitoMcpReadToolsAvailable(
    ["items_get_items_info"],
    ["items_get_items_info"],
  ));
  assert.doesNotThrow(() => assertAvitoMcpReadToolsAvailable(
    ["autoload_user_docs_tree"],
    [],
  ));
  assert.throws(
    () => assertAvitoMcpReadToolsAvailable(["items_get_items_info"], ["items_post_item_analytics"]),
    /missing required read tools: items_post_item_analytics/,
  );
});

test("Avito MCP runtime can serve the HTTP preview through an explicit offline test fixture", async () => {
  const runtime = await startAvitoMcpReadRuntime({
    NODE_ENV: "test",
    CONTENT_STUDIO_TEST_AVITO_MCP_FIXTURE: "1",
  });
  assert.ok(runtime);
  try {
    assert.ok(runtime.availableTools.includes("autoload_user_docs_tree"));
    assert.ok(runtime.availableTools.includes("autoload_user_docs_node_fields"));
    const tree = await runtime.client.autoloadCategoryTree() as {
      categories: Array<{ name: string; slug: string }>;
    };
    assert.equal(tree.categories[0]?.name, "Недвижимость");
    const fields = await runtime.client.autoloadCategoryFields("sale-flats") as {
      node: { name: string; slug: string };
      fields: Array<{ tag: string }>;
    };
    assert.equal(fields.node.slug, "sale-flats");
    assert.ok(fields.fields.some((field) => field.tag === "Title"));
  } finally {
    await runtime.close();
  }
});
