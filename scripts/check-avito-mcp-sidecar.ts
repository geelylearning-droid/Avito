import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { AVITO_MCP_READ_ONLY_TOOLS, AvitoMcpSidecar } from "../src/integrations/avito/mcp-sidecar.js";

const require = createRequire(import.meta.url);
const entry = require.resolve("avito-mcp");
const emptyEnvFile = process.platform === "win32" ? "NUL" : "/dev/null";
const env = { ...process.env };
for (const key of ["Client_id", "Client_secret", "Profile_id"]) delete env[key];
Object.assign(env, {
  AVITO_ENV_FILE: emptyEnvFile,
  AVITO_MCP_MODE: "read_only",
  AVITO_MCP_ALLOW_TOOLS: AVITO_MCP_READ_ONLY_TOOLS.join(","),
  AVITO_MCP_TRANSPORT: "stdio",
  AVITO_MCP_PROTOCOL_ERA: "legacy",
});
const health = spawnSync(process.execPath, [entry, "--health"], {
  encoding: "utf8",
  env,
  timeout: 10_000,
});
if (health.error) throw health.error;
if (health.status !== 0) throw new Error(health.stderr || `avito-mcp --health exited with ${health.status}`);
const snapshot = JSON.parse(health.stdout) as Record<string, unknown>;
const safety = snapshot.safety as Record<string, unknown> | undefined;
if (snapshot.name !== "avito-mcp" || snapshot.version !== "2.1.1" ||
    safety?.mode !== "read_only" || snapshot.transport !== "stdio" ||
    snapshot.credentialsConfigured !== false) {
  throw new Error("Installed avito-mcp package did not report the expected offline read-only posture");
}

const sidecar = new AvitoMcpSidecar({
  command: process.execPath,
  args: [entry],
  env: {
    Client_id: "",
    Client_secret: "",
    Profile_id: "",
    AVITO_ENV_FILE: emptyEnvFile,
  },
});
try {
  await sidecar.start();
  const tools = await sidecar.listTools();
  const names = new Set(tools.map((tool) => tool.name));
  const missing = AVITO_MCP_READ_ONLY_TOOLS.filter((name) => !names.has(name));
  if (missing.length) {
    throw new Error(`Pinned avito-mcp package is missing expected read-only tools: ${missing.join(", ")}`);
  }
  process.stdout.write(
    `avito-mcp ${String(snapshot.version)} passed health + real stdio MCP initialize/tools/list. ${tools.length} read-only tools are exposed; no Avito credentials or API requests were used.\n`,
  );
} finally {
  await sidecar.close();
}
