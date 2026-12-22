import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { AVITO_MCP_READ_ONLY_TOOLS } from "../src/integrations/avito/mcp-sidecar.js";

const require = createRequire(import.meta.url);
const entry = require.resolve("avito-mcp");
const env = { ...process.env };
for (const key of ["Client_id", "Client_secret", "Profile_id"]) delete env[key];
Object.assign(env, {
  AVITO_ENV_FILE: process.platform === "win32" ? "NUL" : "/dev/null",
  AVITO_MCP_MODE: "read_only",
  AVITO_MCP_ALLOW_TOOLS: AVITO_MCP_READ_ONLY_TOOLS.join(","),
  AVITO_MCP_TRANSPORT: "stdio",
  AVITO_MCP_PROTOCOL_ERA: "legacy",
});
const result = spawnSync(process.execPath, [entry, "--health"], {
  encoding: "utf8",
  env,
  timeout: 10_000,
});
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(result.stderr || `avito-mcp --health exited with ${result.status}`);
const health = JSON.parse(result.stdout) as Record<string, unknown>;
const safety = health.safety as Record<string, unknown> | undefined;
if (health.name !== "avito-mcp" || health.version !== "2.1.1" ||
    safety?.mode !== "read_only" || health.transport !== "stdio" ||
    health.credentialsConfigured !== false) {
  throw new Error("Installed avito-mcp package did not report the expected offline read-only posture");
}
process.stdout.write(`avito-mcp ${String(health.version)} is installed; health check passed in read-only mode with no Avito credentials. ${AVITO_MCP_READ_ONLY_TOOLS.length} tools are allowlisted for the application gateway.\n`);
