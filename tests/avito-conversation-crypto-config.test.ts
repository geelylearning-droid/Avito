import assert from "node:assert/strict";
import test from "node:test";
import { loadAvitoConversationCryptoConfig } from "../src/application/ingestion/avito-conversation-crypto-config.js";

const encryptionKey = Buffer.from("0123456789abcdef0123456789abcdef", "utf8");

test("loads dedicated HMAC and AES-256 keys from private environment values", () => {
  const config = loadAvitoConversationCryptoConfig({
    AVITO_CONVERSATION_HMAC_KEY: "separate-hmac-key-material-at-least-32-bytes",
    AVITO_CONVERSATION_ENCRYPTION_KEY: encryptionKey.toString("base64"),
    AVITO_CONVERSATION_ENCRYPTION_KEY_VERSION: "v1",
  });
  assert.equal(config.hmacKey, "separate-hmac-key-material-at-least-32-bytes");
  assert.deepEqual(config.encryptionKey, encryptionKey);
  assert.equal(config.encryptionKeyVersion, "v1");
});

test("fails closed when keys are absent, weak, malformed or reused", () => {
  assert.throws(() => loadAvitoConversationCryptoConfig({}), /HMAC_KEY/);
  assert.throws(() => loadAvitoConversationCryptoConfig({
    AVITO_CONVERSATION_HMAC_KEY: "short",
    AVITO_CONVERSATION_ENCRYPTION_KEY: encryptionKey.toString("base64"),
    AVITO_CONVERSATION_ENCRYPTION_KEY_VERSION: "v1",
  }), /32 UTF-8 bytes/);
  assert.throws(() => loadAvitoConversationCryptoConfig({
    AVITO_CONVERSATION_HMAC_KEY: "hmac-key-material-at-least-32-bytes-long",
    AVITO_CONVERSATION_ENCRYPTION_KEY: "not-base64",
    AVITO_CONVERSATION_ENCRYPTION_KEY_VERSION: "v1",
  }), /canonical base64/);
  assert.throws(() => loadAvitoConversationCryptoConfig({
    AVITO_CONVERSATION_HMAC_KEY: encryptionKey.toString("utf8"),
    AVITO_CONVERSATION_ENCRYPTION_KEY: encryptionKey.toString("base64"),
    AVITO_CONVERSATION_ENCRYPTION_KEY_VERSION: "v1",
  }), /must be different/);
});
