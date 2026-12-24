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
