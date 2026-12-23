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
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const missing = AVITO_MCP_READ_ONLY_TOOLS.filter((name) => !byName.has(name));
  if (missing.length) {
    throw new Error(`Pinned avito-mcp package is missing expected read-only tools: ${missing.join(", ")}`);
  }

  // Verify the exact JSON Schemas exported by the pinned package, not just
  // tool names. This is an offline contract check: initialize/tools/list only.
  const requireSchema = (
    name: string,
    required: readonly string[],
    properties: readonly string[],
  ): void => {
    const schema = byName.get(name)?.inputSchema as {
      required?: unknown;
      properties?: Record<string, unknown>;
    } | undefined;
    if (!schema || (schema.required !== undefined && !Array.isArray(schema.required)) || !schema.properties) {
      throw new Error(`Pinned avito-mcp tool has no usable input schema: ${name}`);
    }
    // JSON Schema omits "required" when every argument is optional.
    const actualRequired = new Set((Array.isArray(schema.required) ? schema.required : [])
      .filter((value): value is string => typeof value === "string"));
    const actualProperties = new Set(Object.keys(schema.properties));
    const missingRequired = required.filter((key) => !actualRequired.has(key));
    const missingProperties = properties.filter((key) => !actualProperties.has(key));
    if (missingRequired.length || missingProperties.length) {
      throw new Error(
        `Pinned avito-mcp schema drift for ${name}: missing required=[${missingRequired.join(",")}], properties=[${missingProperties.join(",")}]`,
      );
    }
  };

  requireSchema("items_get_items_info", [], ["page", "per_page", "status", "category", "updatedAtFrom"]);
  requireSchema("items_post_item_analytics", ["dateFrom", "dateTo", "metrics", "grouping", "limit", "offset"], ["filter", "sort", "user_id"]);
  requireSchema("items_post_vas_prices", ["itemIds"], ["itemIds", "userId"]);
  requireSchema("messenger_get_chats_v2", [], ["item_ids", "limit", "offset", "unread_only", "chat_types", "user_id"]);
  requireSchema("messenger_get_chat_by_id_v2", ["chat_id"], ["chat_id", "user_id"]);
  requireSchema("messenger_get_messages_v3", ["chat_id"], ["chat_id", "limit", "offset", "user_id"]);
  requireSchema("autoload_user_docs_tree", [], []);
  requireSchema("autoload_user_docs_node_fields", ["node_slug"], ["node_slug"]);

  process.stdout.write(
    `avito-mcp ${String(snapshot.version)} passed offline health, stdio initialize/tools/list and key tool-schema contracts. ${tools.length} read-only tools are exposed; no Avito credentials or API requests were used.\n`,
  );
} finally {
  await sidecar.close();
}
