import { createRequire } from "node:module";
import { AvitoMcpReadClient } from "./mcp-read-client.js";
import { AvitoMcpSidecar, type AvitoMcpReadTool } from "./mcp-sidecar.js";

export interface AvitoMcpReadRuntime {
  client: AvitoMcpReadClient;
  availableTools: readonly string[];
  close(): Promise<void>;
}

export function assertAvitoMcpReadToolsAvailable(
  availableTools: readonly string[],
  requiredTools: readonly AvitoMcpReadTool[],
): void {
  const available = new Set(availableTools);
  const missing = requiredTools.filter((name) => !available.has(name));
  if (missing.length) {
    throw new Error("Avito MCP runtime is missing required read tools: " + missing.join(", "));
  }
}

/**
 * Starts the pinned avito-mcp package as an internal read-only stdio sidecar.
 * No Avito API request is made during startup: only MCP initialize/tools/list.
 */
export async function startAvitoMcpReadRuntime(
  env: Record<string, string | undefined> = process.env,
  options: { requiredTools?: readonly AvitoMcpReadTool[] } = {},
): Promise<AvitoMcpReadRuntime | undefined> {
  const clientId = env.AVITO_CLIENT_ID?.trim();
  const clientSecret = env.AVITO_CLIENT_SECRET?.trim();
  if (!clientId && !clientSecret) return undefined;
  if (!clientId || !clientSecret) {
    throw new Error("AVITO_CLIENT_ID and AVITO_CLIENT_SECRET must be configured together");
  }

  const profileId = env.AVITO_PROFILE_ID?.trim() || env.AVITO_USER_ID?.trim();
  if (!profileId || !/^\d+$/.test(profileId) || Number(profileId) <= 0) {
    throw new Error("AVITO_PROFILE_ID (or AVITO_USER_ID) must be a positive numeric Avito profile id for MCP");
  }

  const timeoutMs = Number(env.AVITO_MCP_REQUEST_TIMEOUT_MS ?? "15000");
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000) {
    throw new Error("AVITO_MCP_REQUEST_TIMEOUT_MS must be an integer between 1000 and 60000");
  }

  const require = createRequire(import.meta.url);
  const entry = require.resolve("avito-mcp");
  const sidecar = new AvitoMcpSidecar({
    command: process.execPath,
    args: [entry],
    requestTimeoutMs: timeoutMs,
    env: {
      Client_id: clientId,
      Client_secret: clientSecret,
      Profile_id: profileId,
    },
  });

  try {
    await sidecar.start();
    const tools = await sidecar.listTools();
    assertAvitoMcpReadToolsAvailable(tools.map((tool) => tool.name), options.requiredTools ?? []);
    return {
      client: new AvitoMcpReadClient(sidecar),
      availableTools: Object.freeze(tools.map((tool) => tool.name)),
      close: () => sidecar.close(),
    };
  } catch (error) {
    await sidecar.close();
    throw error;
  }
}
