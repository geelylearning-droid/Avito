import { createRequire } from "node:module";
import { loadAvitoConfig } from "./config.js";
import { AvitoMcpReadClient } from "./mcp-read-client.js";
import { AvitoMcpSidecar, type AvitoMcpReadTool } from "./mcp-sidecar.js";

export interface AvitoMcpMessengerRuntimeSettings {
  profileId: string;
  requestTimeoutMs: number;
}

export function resolveAvitoMcpMessengerRuntimeSettings(
  env: Record<string,string|undefined> = process.env,
): AvitoMcpMessengerRuntimeSettings {
  const profileId=(env.AVITO_MCP_PROFILE_ID?.trim()||env.AVITO_PROFILE_ID?.trim()||env.AVITO_USER_ID?.trim()||"");
  if(!/^\d+$/.test(profileId)||!Number.isSafeInteger(Number(profileId))||Number(profileId)<=0) {
    throw new Error("AVITO_MCP_PROFILE_ID or AVITO_PROFILE_ID or AVITO_USER_ID must be a positive numeric profile ID");
  }
  const rawTimeout=env.AVITO_MCP_REQUEST_TIMEOUT_MS?.trim();
  const requestTimeoutMs=rawTimeout?Number(rawTimeout):15_000;
  if(!Number.isSafeInteger(requestTimeoutMs)||requestTimeoutMs<1_000||requestTimeoutMs>60_000) {
    throw new Error("AVITO_MCP_REQUEST_TIMEOUT_MS must be an integer between 1000 and 60000");
  }
  return {profileId,requestTimeoutMs};
}

export interface AvitoMcpMessengerRuntime {
  client: AvitoMcpReadClient;
  sidecar: AvitoMcpSidecar;
  availableTools: readonly string[];
  close(): Promise<void>;
}

/** Starts a least-privilege read-only MCP runtime for Messenger operations. */
export async function startAvitoMcpMessengerRuntime(
  env: Record<string,string|undefined> = process.env,
  requiredTools: readonly AvitoMcpReadTool[] = ["messenger_get_messages_v3"],
): Promise<AvitoMcpMessengerRuntime> {
  const config=loadAvitoConfig(env);
  const settings=resolveAvitoMcpMessengerRuntimeSettings(env);
  const sidecarEntry=createRequire(import.meta.url).resolve("avito-mcp");
  const sidecar=new AvitoMcpSidecar({
    command:process.execPath,
    args:[sidecarEntry],
    env:{
      Client_id:config.clientId,
      Client_secret:config.clientSecret,
      Profile_id:settings.profileId,
      AVITO_ENV_FILE:process.platform==="win32"?"NUL":"/dev/null",
    },
    requestTimeoutMs:settings.requestTimeoutMs,
    shutdownTimeoutMs:2_000,
  });
  try {
    await sidecar.start();
    const tools=await sidecar.listTools();
    const missing=requiredTools.filter(name=>!tools.some(tool=>tool.name===name));
    if(missing.length) {
      throw new Error("Pinned Avito MCP sidecar is missing required Messenger read tools: "+missing.join(","));
    }
    return {
      client:new AvitoMcpReadClient(sidecar),
      sidecar,
      availableTools:tools.map(tool=>tool.name),
      close:()=>sidecar.close(),
    };
  } catch(error) {
    await sidecar.close();
    throw error;
  }
}
