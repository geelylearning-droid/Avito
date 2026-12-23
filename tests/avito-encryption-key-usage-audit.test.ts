import test from "node:test";
import assert from "node:assert/strict";
import { readAvitoEncryptionKeyUsage } from "../src/application/ingestion/avito-encryption-key-usage-audit.js";

test("encryption key usage audit reports aggregate version counts only", async () => {
  let capturedSql = "";
  const rows = [
    { tableName: "avito_conversations", keyColumn: "provider_chat_id_key_version", keyVersion: "v1", rowCount: "4" },
    { tableName: "avito_conversation_messages", keyColumn: "encryption_key_version", keyVersion: "v2", rowCount: "9" },
    { tableName: "avito_webhook_inbox", keyColumn: "encryption_key_version", keyVersion: "<missing>", rowCount: "1" },
  ];
  const result = await readAvitoEncryptionKeyUsage({
    async query(sql) {
      capturedSql = sql;
      return { rows };
    },
  });
  assert.deepEqual(result, rows);
  assert.match(capturedSql, /avito_conversations/);
  assert.match(capturedSql, /avito_conversation_messages/);
  assert.match(capturedSql, /avito_webhook_inbox/);
  assert.match(capturedSql, /provider_chat_id_key_version/);
  assert.match(capturedSql, /provider_message_id_key_version/);
  assert.match(capturedSql, /encryption_key_version/);
  assert.match(capturedSql, /<missing>/);
  assert.doesNotMatch(capturedSql, /provider_chat_id_ciphertext|provider_message_id_ciphertext|payload_ciphertext|avito_account_id/i);
  assert.ok(capturedSql.includes("COUNT(*)::text"));
  assert.match(capturedSql, /GROUP BY/);
});
