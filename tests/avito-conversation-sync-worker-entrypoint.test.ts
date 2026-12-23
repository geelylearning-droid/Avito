import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("periodic conversation sync worker validates all persistence schema before MCP startup",async()=>{
  const entry=fileURLToPath(new URL("../scripts/avito-conversation-sync-worker.ts",import.meta.url));
  const source=await readFile(entry,"utf8");
  assert.match(source,/SELECT id,history_complete FROM avito_conversations LIMIT 0/);
  assert.match(source,/SELECT id FROM avito_conversation_messages LIMIT 0/);
  assert.match(source,/SELECT id FROM avito_conversation_sync_runs LIMIT 0/);
  assert.match(source,/SELECT avito_account_id FROM avito_conversation_sync_state LIMIT 0/);
});
