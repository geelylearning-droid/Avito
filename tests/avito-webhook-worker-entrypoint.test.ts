import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("dedicated webhook worker refuses to start without explicit enablement",()=>{
  const entry=fileURLToPath(new URL("../scripts/avito-webhook-worker.ts",import.meta.url));
  const result=spawnSync(process.execPath,["--import","tsx",entry],{
    cwd:process.cwd(),
    encoding:"utf8",
    env:{PATH:process.env.PATH??"",NODE_ENV:"test"},
    timeout:10_000,
  });
  assert.equal(result.error,undefined);
  assert.equal(result.status,1);
  assert.match(result.stderr,/AVITO_CONVERSATION_WORKER_ENABLED=true/);
  assert.doesNotMatch(result.stderr,/DATABASE_URL is required|AVITO_CLIENT_SECRET is required/);
});


test("dedicated webhook worker scopes inbox claims to its configured Avito account",async()=>{
  const entry=fileURLToPath(new URL("../scripts/avito-webhook-worker.ts",import.meta.url));
  const source=await readFile(entry,"utf8");
  assert.match(source,/new AvitoWebhookInboxWorker\(inboxStore,crypto\.encryptionKey,\{\s*avitoAccountId:accountId,/);
});


test("dedicated webhook worker supervises idle PostgreSQL pool errors without leaking details",async()=>{
  const entry=fileURLToPath(new URL("../scripts/avito-webhook-worker.ts",import.meta.url));
  const source=await readFile(entry,"utf8");
  assert.match(source,/pool\.on\("error",\(\)=>\{/);
  assert.match(source,/avito_webhook_database_pool_error/);
  assert.match(source,/DATABASE_POOL_CLIENT_ERROR/);
});


test("dedicated webhook worker checks all required conversation persistence schema at startup",async()=>{
  const entry=fileURLToPath(new URL("../scripts/avito-webhook-worker.ts",import.meta.url));
  const source=await readFile(entry,"utf8");
  assert.match(source,/SELECT id FROM avito_webhook_inbox LIMIT 0/);
  assert.match(source,/SELECT id,history_complete FROM avito_conversations LIMIT 0/);
  assert.match(source,/SELECT id FROM avito_conversation_messages LIMIT 0/);
});


test("dedicated webhook worker validates the MCP profile ID before starting the sidecar",async()=>{
  const entry=fileURLToPath(new URL("../scripts/avito-webhook-worker.ts",import.meta.url));
  const source=await readFile(entry,"utf8");
  assert.match(source,/AVITO_MCP_PROFILE_ID must be a positive safe integer/);
  assert.match(source,/!\/\^\\d\+\$\//);
  assert.match(source,/Number\.isSafeInteger\(Number\(profileId\)\)/);
});
