import assert from "node:assert/strict";
import test from "node:test";
import { loadAvitoConversationCryptoConfig } from "../src/application/ingestion/avito-conversation-crypto-config.js";
import { decryptAvitoValue, encryptAvitoValue } from "../src/application/ingestion/avito-conversation-storage.js";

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

test("established BASE64 environment name survives a fresh runtime restart", () => {
  const env = {
    AVITO_CONVERSATION_HMAC_KEY: "separate-hmac-key-material-at-least-32-bytes",
    AVITO_CONVERSATION_ENCRYPTION_KEY_BASE64: encryptionKey.toString("base64"),
    AVITO_CONVERSATION_ENCRYPTION_KEY_VERSION: "v1",
  };
  const firstProcessConfig = loadAvitoConversationCryptoConfig(env);
  const stored = encryptAvitoValue(
    "Synthetic buyer message",
    firstProcessConfig.encryptionKey,
    firstProcessConfig.encryptionKeyVersion,
    "conversation:restart:message:1",
  );
  // A new process loads fresh environment state; it must decrypt existing rows.
  const restartedProcessConfig = loadAvitoConversationCryptoConfig({ ...env });
  assert.equal(restartedProcessConfig.encryptionKeyVersion, stored.keyVersion);
  assert.equal(
    decryptAvitoValue(stored, restartedProcessConfig.encryptionKey, "conversation:restart:message:1"),
    "Synthetic buyer message",
  );
});

test("supports the concise encryption key alias and defaults the initial key version", () => {
  const config = loadAvitoConversationCryptoConfig({
    AVITO_CONVERSATION_HMAC_KEY: "separate-hmac-key-material-at-least-32-bytes",
    AVITO_CONVERSATION_ENCRYPTION_KEY: encryptionKey.toString("base64"),
  });
  assert.equal(config.encryptionKeyVersion, "v1");
  assert.deepEqual(config.encryptionKey, encryptionKey);
});


test("loads retained historical encryption keys for versioned decryption during rotation", () => {
  const previousKey = Buffer.from("abcdef0123456789abcdef0123456789", "utf8");
  const config = loadAvitoConversationCryptoConfig({
    AVITO_CONVERSATION_HMAC_KEY: "separate-hmac-key-material-at-least-32-bytes",
    AVITO_CONVERSATION_ENCRYPTION_KEY_BASE64: encryptionKey.toString("base64"),
    AVITO_CONVERSATION_ENCRYPTION_KEY_VERSION: "v2",
    AVITO_CONVERSATION_ENCRYPTION_PREVIOUS_KEYS: JSON.stringify({ v1: previousKey.toString("base64") }),
  });
  assert.deepEqual(config.encryptionKeys.get("v1"), previousKey);
  assert.deepEqual(config.encryptionKeys.get("v2"), encryptionKey);
  assert.equal(config.encryptionKeys.size, 2);
});

test("rejects malformed, duplicate-version, weak or reused historical encryption keys", () => {
  const base = {
    AVITO_CONVERSATION_HMAC_KEY: "separate-hmac-key-material-at-least-32-bytes",
    AVITO_CONVERSATION_ENCRYPTION_KEY_BASE64: encryptionKey.toString("base64"),
    AVITO_CONVERSATION_ENCRYPTION_KEY_VERSION: "v2",
  };
  assert.throws(() => loadAvitoConversationCryptoConfig({ ...base, AVITO_CONVERSATION_ENCRYPTION_PREVIOUS_KEYS: "not-json" }), /JSON object/);
  assert.throws(() => loadAvitoConversationCryptoConfig({ ...base, AVITO_CONVERSATION_ENCRYPTION_PREVIOUS_KEYS: JSON.stringify({ v2: encryptionKey.toString("base64") }) }), /duplicates the active version/);
  assert.throws(() => loadAvitoConversationCryptoConfig({ ...base, AVITO_CONVERSATION_ENCRYPTION_PREVIOUS_KEYS: JSON.stringify({ v1: "short" }) }), /32 bytes/);
  assert.throws(() => loadAvitoConversationCryptoConfig({ ...base, AVITO_CONVERSATION_ENCRYPTION_PREVIOUS_KEYS: JSON.stringify({ v1: encryptionKey.toString("base64") }) }), /must be distinct/);
});


test("rejects unsafe active encryption key versions", () => {
  const base = {
    AVITO_CONVERSATION_HMAC_KEY: "separate-hmac-key-material-at-least-32-bytes",
    AVITO_CONVERSATION_ENCRYPTION_KEY_BASE64: encryptionKey.toString("base64"),
  };
  for (const version of ["", "../v1", "v1:other", "x".repeat(65), "v1\n"]) {
    assert.throws(() => loadAvitoConversationCryptoConfig({
      ...base, AVITO_CONVERSATION_ENCRYPTION_KEY_VERSION: version,
    }), /safe version characters/);
  }
});
