import assert from "node:assert/strict";
import test from "node:test";
import { resolveAvitoMcpMessengerRuntimeSettings } from "../src/integrations/avito/mcp-messenger-runtime.js";

test("Messenger MCP runtime prefers its explicit profile ID and validates the timeout",()=>{
  assert.deepEqual(resolveAvitoMcpMessengerRuntimeSettings({
    AVITO_MCP_PROFILE_ID:"123",
    AVITO_PROFILE_ID:"456",
    AVITO_USER_ID:"789",
    AVITO_MCP_REQUEST_TIMEOUT_MS:"20000",
  }),{profileId:"123",requestTimeoutMs:20_000});
});

test("Messenger MCP runtime falls back to the Avito account ID when no profile override is set",()=>{
  assert.deepEqual(resolveAvitoMcpMessengerRuntimeSettings({AVITO_USER_ID:"321"}),{
    profileId:"321",requestTimeoutMs:15_000,
  });
});

test("Messenger MCP runtime rejects invalid profile IDs and timeouts",()=>{
  assert.throws(()=>resolveAvitoMcpMessengerRuntimeSettings({AVITO_USER_ID:"not-numeric"}),/positive numeric profile ID/);
  assert.throws(()=>resolveAvitoMcpMessengerRuntimeSettings({AVITO_USER_ID:"321",AVITO_MCP_REQUEST_TIMEOUT_MS:"999"}),/between 1000 and 60000/);
});

test("Messenger MCP runtime fails before spawning a sidecar when credentials are absent", async () => {
  const { startAvitoMcpMessengerRuntime } = await import("../src/integrations/avito/mcp-messenger-runtime.js");
  await assert.rejects(startAvitoMcpMessengerRuntime({}), /AVITO_CLIENT_ID/);
});