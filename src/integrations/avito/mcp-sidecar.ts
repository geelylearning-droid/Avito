import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface, type Interface } from "node:readline";

/**
 * The first Content Studio boundary to avito-mcp.
 *
 * It intentionally exposes a small read-only application gateway, not arbitrary
 * MCP invocation. The sidecar itself is started in read_only mode and with the
 * same explicit allowlist enforced again in this process.
 */
export const AVITO_MCP_READ_ONLY_TOOLS = [
  "user_get_user_info_self",
  "user_get_user_balance",
  "items_get_items_info",
  "items_get_item_info",
  "items_post_calls_stats",
  "items_post_item_stats_shallow",
  "items_post_item_analytics",
  "items_post_vas_prices",
  "items_post_account_spendings",
  "messenger_get_chats_v2",
  "messenger_get_chat_by_id_v2",
  "messenger_get_messages_v3",
  "messenger_get_voice_files",
  "messenger_get_subscriptions",
  "autoload_get_profile",
  "autoload_user_docs_tree",
  "autoload_user_docs_node_fields",
  "autoload_get_ad_ids_by_avito_ids",
  "autoload_get_avito_ids_by_ad_ids",
  "autoload_get_profile_v2",
  "autoload_get_reports_v2",
  "autoload_get_autoload_items_info_v2",
  "autoload_get_last_completed_report",
  "autoload_get_report_by_id_v2",
  "autoload_get_report_items_by_id",
  "autoload_get_report_items_fees_by_id",
  "autoload_get_last_completed_report_v3",
  "autoload_get_report_by_id_v3",
] as const;

export type AvitoMcpReadTool = (typeof AVITO_MCP_READ_ONLY_TOOLS)[number];

export interface AvitoMcpTool {
  name: string;
  description?: string;
  inputSchema: Readonly<Record<string, unknown>>;
  annotations?: Readonly<Record<string, unknown>>;
}

export interface AvitoMcpCallResult {
  content: readonly Readonly<Record<string, unknown>>[];
  structuredContent?: unknown;
  isError?: boolean;
}

export interface AvitoMcpSidecarOptions {
  command: string;
  args?: readonly string[];
  env?: Readonly<Record<string, string>>;
  requestTimeoutMs?: number;
  shutdownTimeoutMs?: number;
}

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string;
  result?: unknown;
  error?: { code?: number; message?: string; data?: unknown };
}

interface PendingRequest {
  resolve(value: unknown): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function isTool(value: unknown): value is AvitoMcpTool {
  const tool = asRecord(value);
  return !!tool && typeof tool.name === "string" &&
    !!asRecord(tool.inputSchema);
}

export class AvitoMcpSidecar {
  private child?: ChildProcessWithoutNullStreams;
  private lines?: Interface;
  private nextId = 0;
  private readonly pending = new Map<number, PendingRequest>();
  private readonly requestTimeoutMs: number;
  private readonly shutdownTimeoutMs: number;
  private started = false;
  private closed = false;
  private availableTools = new Map<string, AvitoMcpTool>();

  constructor(private readonly options: AvitoMcpSidecarOptions) {
    this.requestTimeoutMs = options.requestTimeoutMs ?? 15_000;
    this.shutdownTimeoutMs = options.shutdownTimeoutMs ?? 2_000;
    if (!options.command.trim()) throw new Error("Avito MCP sidecar command is required");
  }

  async start(): Promise<void> {
    if (this.started) return;
    if (this.closed) throw new Error("Avito MCP sidecar is already closed");

    const allowTools = AVITO_MCP_READ_ONLY_TOOLS.join(",");
    const child = spawn(this.options.command, [...(this.options.args ?? [])], {
      env: {
        ...process.env,
        ...(this.options.env ?? {}),
        AVITO_MCP_MODE: "read_only",
        AVITO_MCP_ALLOW_TOOLS: allowTools,
        AVITO_MCP_CONFIRMATION_MODE: "all_destructive",
        AVITO_MCP_TRANSPORT: "stdio",
        AVITO_MCP_PROTOCOL_ERA: "legacy",
      },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    this.child = child;
    child.stderr?.resume(); // Drain diagnostics; stdout is reserved for MCP JSON-RPC frames.
    this.lines = createInterface({ input: child.stdout });
    this.lines.on("line", (line) => this.onLine(line));
    child.on("error", (error) => this.failAll(error));
    child.on("exit", (code, signal) => {
      this.failAll(new Error(`Avito MCP sidecar exited (code=${code ?? "null"}, signal=${signal ?? "none"})`));
    });

    const initialized = asRecord(await this.request("initialize", {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "content-studio", version: "0.1.0" },
    }));
    if (!initialized || typeof initialized.protocolVersion !== "string") {
      await this.close();
      throw new Error("Avito MCP sidecar returned an invalid initialize response");
    }
    this.writeNotification("notifications/initialized", {});
    this.started = true;
  }

  async listTools(): Promise<readonly AvitoMcpTool[]> {
    this.assertStarted();
    const tools: AvitoMcpTool[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 20; page += 1) {
      const result = asRecord(await this.request("tools/list", cursor ? { cursor } : {}));
      if (!result || !Array.isArray(result.tools) || result.tools.some((tool) => !isTool(tool))) {
        throw new Error("Avito MCP sidecar returned an invalid tools/list response");
      }
      tools.push(...result.tools as AvitoMcpTool[]);
      cursor = typeof result.nextCursor === "string" && result.nextCursor ? result.nextCursor : undefined;
      if (!cursor) {
        const exposedTools = tools.filter((tool) =>
          (AVITO_MCP_READ_ONLY_TOOLS as readonly string[]).includes(tool.name),
        );
        this.availableTools = new Map(exposedTools.map((tool) => [tool.name, tool]));
        return exposedTools;
      }
    }
    throw new Error("Avito MCP sidecar tools/list exceeded the pagination safety limit");
  }

  async callReadTool(name: AvitoMcpReadTool, args: Readonly<Record<string, unknown>> = {}): Promise<AvitoMcpCallResult> {
    this.assertStarted();
    if (!(AVITO_MCP_READ_ONLY_TOOLS as readonly string[]).includes(name)) {
      throw new Error(`Avito MCP tool is not in the read-only allowlist: ${name}`);
    }
    if (!this.availableTools.has(name)) {
      await this.listTools();
    }
    if (!this.availableTools.has(name)) {
      throw new Error(`Avito MCP read tool is unavailable for this account/configuration: ${name}`);
    }
    const result = asRecord(await this.request("tools/call", { name, arguments: args }));
    if (!result || !Array.isArray(result.content)) {
      throw new Error(`Avito MCP returned an invalid tools/call result for ${name}`);
    }
    if (result.isError === true) {
      const errorText = result.content
        .filter((item) => item.type === "text" && typeof item.text === "string")
        .map((item) => String(item.text))
        .join("\\n")
        .replace(/Bearer\\s+\\S+/gi, "Bearer [REDACTED]")
        .replace(/(client[_-]?secret|access[_-]?token|refresh[_-]?token|authorization)(\\s*[:=]\\s*)[^\\s,;]+/gi, "$1$2[REDACTED]")
        .slice(0, 500);
      throw new Error(`Avito MCP read tool failed: ${name}${errorText ? `: ${errorText}` : ""}`);
    }
    return {
      content: result.content.filter((item): item is Record<string, unknown> => !!asRecord(item)),
      ...(Object.prototype.hasOwnProperty.call(result, "structuredContent")
        ? { structuredContent: result.structuredContent }
        : {}),
      ...(typeof result.isError === "boolean" ? { isError: result.isError } : {}),
    };
  }

  /** True only while the child process is alive and the gateway has not been closed. */
  isRunning(): boolean {
    return this.started && !this.closed && !!this.child &&
      this.child.exitCode === null && this.child.signalCode === null;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.lines?.close();
    const child = this.child;
    if (!child) return;
    if (child.exitCode !== null || child.signalCode !== null) return;

    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        resolve();
      }, this.shutdownTimeoutMs);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
      child.stdin.end();
      child.kill("SIGTERM");
    });
  }

  private assertStarted(): void {
    if (!this.started || this.closed || !this.child || this.child.exitCode !== null) {
      throw new Error("Avito MCP sidecar is not running");
    }
  }

  private writeNotification(method: string, params: Record<string, unknown>): void {
    if (!this.child || this.child.stdin.destroyed) throw new Error("Avito MCP sidecar stdin is unavailable");
    this.child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
  }

  private request(method: string, params: Record<string, unknown>): Promise<unknown> {
    const child = this.child;
    if (!child || child.exitCode !== null || child.signalCode !== null || child.stdin.destroyed) {
      return Promise.reject(new Error("Avito MCP sidecar process is unavailable"));
    }
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Avito MCP request timed out: ${method}`));
      }, this.requestTimeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n", (error) => {
        if (!error) return;
        const pending = this.pending.get(id);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.pending.delete(id);
        pending.reject(error);
      });
    });
  }

  private onLine(line: string): void {
    if (!line.trim()) return;
    let frame: JsonRpcResponse;
    try {
      frame = JSON.parse(line) as JsonRpcResponse;
    } catch {
      this.failAll(new Error("Avito MCP sidecar wrote a non-JSON line to stdout"));
      return;
    }
    if (frame.id === undefined || frame.id === null) return;
    const id = Number(frame.id);
    const pending = this.pending.get(id);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending.delete(id);
    if (frame.error) {
      pending.reject(new Error(`Avito MCP RPC ${frame.error.code ?? "error"}: ${frame.error.message ?? "unknown error"}`));
    } else {
      pending.resolve(frame.result);
    }
  }

  private failAll(error: Error): void {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
      this.pending.delete(id);
    }
  }
}
