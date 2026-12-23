import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");

test("Content Studio exposes an authenticated persisted agent profile editor", () => {
  assert.ok(source.includes('req.url === "/api/agent-profile"'));
  assert.ok(source.includes('req.method === "PUT" && req.url === "/api/agent-profile"'));
  assert.ok(source.includes("agentProfileStore.save(raw)"));
  assert.ok(source.includes('id="agent-profile-panel"'));
  assert.ok(source.includes('fetch("/api/agent-profile"'));
  assert.ok(source.includes('fetch("/api/agent-profile",{method:"PUT"'));
});

test("single-lot copy receives the saved agent persona and missing profile blocks publication readiness", () => {
  assert.ok(source.includes("const brokerPersona = agentProfileStore ? await agentProfileStore.get() : undefined;"));
  assert.ok(source.includes("...(brokerPersona ? { brokerPersona } : {})"));
  assert.ok(source.includes('code: "agent_profile_missing"'));
  assert.ok(source.includes("publicationReady: !!brokerPersona"));
});

test("batch generation pins the agent profile in its idempotent generation context", () => {
  assert.ok(source.includes("brokerPersona: brokerPersona ?? null"));
  assert.ok(source.includes("generationContext.brokerPersona"));
  assert.ok(source.includes("...(brokerPersona ? { brokerPersona } : {})"));
  assert.ok(source.includes("agentProfileConfigured: !!brokerPersona"));
  assert.ok(source.includes("publicationReady: !!brokerPersona"));
});
