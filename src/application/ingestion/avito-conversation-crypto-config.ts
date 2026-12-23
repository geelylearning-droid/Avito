export interface AvitoConversationCryptoConfig {
  hmacKey: string;
  encryptionKey: Buffer;
  encryptionKeyVersion: string;
}

/**
 * Loads dedicated conversation keys from private runtime environment variables.
 * No generated fallback is allowed: a restart must use the same managed keys.
 */
export function loadAvitoConversationCryptoConfig(
  env: NodeJS.ProcessEnv = process.env,
): AvitoConversationCryptoConfig {
  const hmacKey = env.AVITO_CONVERSATION_HMAC_KEY?.trim() ?? "";
  const encodedEncryptionKey = env.AVITO_CONVERSATION_ENCRYPTION_KEY_BASE64?.trim()
    || env.AVITO_CONVERSATION_ENCRYPTION_KEY?.trim()
    || "";
  const encryptionKeyVersion = env.AVITO_CONVERSATION_ENCRYPTION_KEY_VERSION?.trim() || "v1";
  if (Buffer.byteLength(hmacKey, "utf8") < 32) {
    throw new Error("AVITO_CONVERSATION_HMAC_KEY must contain at least 32 UTF-8 bytes");
  }
  if (!encodedEncryptionKey || !encryptionKeyVersion) {
    throw new Error("Avito conversation encryption key and key version are required");
  }
  const encryptionKey = Buffer.from(encodedEncryptionKey, "base64");
  if (encryptionKey.length !== 32 || encryptionKey.toString("base64").replace(/=+$/, "") !== encodedEncryptionKey.replace(/=+$/, "")) {
    throw new Error("AVITO_CONVERSATION_ENCRYPTION_KEY must be a canonical base64-encoded 32-byte key");
  }
  if (Buffer.from(hmacKey, "utf8").equals(encryptionKey)) {
    throw new Error("Avito conversation HMAC and encryption keys must be different");
  }
  return { hmacKey, encryptionKey, encryptionKeyVersion };
}
