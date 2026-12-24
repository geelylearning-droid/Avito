import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { AvitoMcpSidecar } from "../src/integrations/avito/mcp-sidecar.js";
import { AvitoMcpReadClient } from "../src/integrations/avito/mcp-read-client.js";
import { AvitoMcpInventorySource } from "../src/integrations/avito/mcp-inventory-source.js";
import { AvitoMcpAutoloadSchemaSource } from "../src/integrations/avito/mcp-autoload-schema-source.js";

const fixture = fileURLToPath(new URL("./fixtures/avito-mcp-fake-sidecar.mjs", import.meta.url));

test("Avito MCP gateway initializes, discovers tools and reads fictional data through stdio", async () => {
  const sidecar = new AvitoMcpSidecar({
    command: process.execPath,
    args: [fixture],
    env: { AVITO_MCP_MODE: "full_access", AVITO_MCP_ALLOW_TOOLS: "items_update_price" },
    requestTimeoutMs: 2_000,
  });
  try {
    await sidecar.start();
    const tools = await sidecar.listTools();
    assert.deepEqual(tools.map((tool) => tool.name), [
      "user_get_user_balance", "items_get_items_info",
      "autoload_user_docs_tree", "autoload_user_docs_node_fields",
    ]);

    const result = await sidecar.callReadTool("user_get_user_balance");
    assert.deepEqual(result.structuredContent, {
      real: 5000, bonus: 0, currency: "RUB", fixture: true,
    });
    assert.equal(result.isError, undefined);
  } finally {
    await sidecar.close();
  }
});

test("Avito MCP gateway refuses money and Autoload publication mutations locally, even if a caller circumvents TypeScript", async () => {
  const sidecar = new AvitoMcpSidecar({
    command: process.execPath,
    args: [fixture],
    requestTimeoutMs: 2_000,
  });
  try {
    await sidecar.start();
    await sidecar.listTools();
    for (const tool of ["items_update_price", "autoload_create_or_update_profile_v2", "autoload_upload"]) {
      await assert.rejects(
        sidecar.callReadTool(tool as never),
        /not in the read-only allowlist/,
      );
    }
  } finally {
    await sidecar.close();
  }
});

test("Avito MCP gateway refuses a read tool absent from the exposed manifest", async () => {
  const sidecar = new AvitoMcpSidecar({
    command: process.execPath,
    args: [fixture],
    requestTimeoutMs: 2_000,
  });
  try {
    await sidecar.start();
    await sidecar.listTools();
    await assert.rejects(
      sidecar.callReadTool("messenger_get_chats_v2"),
      /unavailable for this account\/configuration/,
    );
  } finally {
    await sidecar.close();
  }
});

test("Avito MCP inventory adapter maps the existing application port from a fictional MCP response", async () => {
  const sidecar = new AvitoMcpSidecar({
    command: process.execPath,
    args: [fixture],
    requestTimeoutMs: 2_000,
  });
  try {
    await sidecar.start();
    const source = new AvitoMcpInventorySource(new AvitoMcpReadClient(sidecar));
    const page = await source.readPage(1);
    assert.equal(page.page, 1);
    assert.equal(page.isLastPage, true);
    assert.deepEqual(page.items, [{
      externalItemId: "987654",
      status: "active",
      raw: { id: 987654, status: "active", title: "Fictional two-bedroom apartment" },
    }]);
  } finally {
    await sidecar.close();
  }
});

test("Avito MCP Autoload adapter resolves an exact category path and parses fields", async () => {
  const sidecar = new AvitoMcpSidecar({
    command: process.execPath,
    args: [fixture],
    requestTimeoutMs: 2_000,
  });
  try {
    await sidecar.start();
    const source = new AvitoMcpAutoloadSchemaSource(new AvitoMcpReadClient(sidecar));
    const schema = await source.autoloadCategoryFieldsByPath([
      "Недвижимость", "Квартиры", "Продажа квартир",
    ]);
    assert.deepEqual(schema.node, { name: "Продажа квартир", slug: "sale-flats" });
    assert.equal(schema.fields[0]?.tag, "Title");
    assert.equal(schema.fields[0]?.content[0]?.required, true);
  } finally {
    await sidecar.close();
  }
});

test("Avito MCP sidecar exposes liveness for a supervising background process", async () => {
  const sidecar = new AvitoMcpSidecar({
    command: process.execPath,
    args: [fixture],
    requestTimeoutMs: 2_000,
  });
  assert.equal(sidecar.isRunning(), false);
  await sidecar.start();
  assert.equal(sidecar.isRunning(), true);
  await sidecar.close();
  assert.equal(sidecar.isRunning(), false);
});
