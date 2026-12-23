export interface AvitoConversationCryptoConfig {
  hmacKey: string;
  encryptionKey: Buffer;
  encryptionKeyVersion: string;
  /** Active key first, followed by retained historical keys for decryption. */
  encryptionKeys: ReadonlyMap<string, Buffer>;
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
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(encryptionKeyVersion)) {
    throw new Error("AVITO_CONVERSATION_ENCRYPTION_KEY_VERSION must be 1-64 safe version characters");
  }
  const encryptionKey = Buffer.from(encodedEncryptionKey, "base64");
  if (encryptionKey.length !== 32 || encryptionKey.toString("base64").replace(/=+$/, "") !== encodedEncryptionKey.replace(/=+$/, "")) {
    throw new Error("AVITO_CONVERSATION_ENCRYPTION_KEY must be a canonical base64-encoded 32-byte key");
  }
  if (Buffer.from(hmacKey, "utf8").equals(encryptionKey)) {
    throw new Error("Avito conversation HMAC and encryption keys must be different");
  }

  const encryptionKeys = new Map<string, Buffer>([[encryptionKeyVersion, encryptionKey]]);
  const previousKeysRaw = env.AVITO_CONVERSATION_ENCRYPTION_PREVIOUS_KEYS?.trim();
  if (previousKeysRaw) {
    let previousKeys: unknown;
    try { previousKeys = JSON.parse(previousKeysRaw) as unknown; }
    catch { throw new Error("AVITO_CONVERSATION_ENCRYPTION_PREVIOUS_KEYS must be a JSON object of key versions to Base64 keys"); }
    if (!previousKeys || typeof previousKeys !== "object" || Array.isArray(previousKeys)) {
      throw new Error("AVITO_CONVERSATION_ENCRYPTION_PREVIOUS_KEYS must be a JSON object");
    }
    for (const [version, encoded] of Object.entries(previousKeys)) {
      if (!/^[A-Za-z0-9._-]{1,64}$/.test(version) || version === encryptionKeyVersion || typeof encoded !== "string" || !encoded.trim()) {
        throw new Error("Previous Avito encryption key entry is invalid or duplicates the active version");
      }
      const key = Buffer.from(encoded, "base64");
      if (key.length !== 32 || key.toString("base64").replace(/=+$/, "") !== encoded.replace(/=+$/, "")) {
        throw new Error("Every previous Avito encryption key must be canonical Base64 for exactly 32 bytes");
      }
      if (key.equals(Buffer.from(hmacKey, "utf8")) || [...encryptionKeys.values()].some(existing => existing.equals(key))) {
        throw new Error("Avito encryption keys must be distinct from the HMAC key and each other");
      }
      encryptionKeys.set(version, key);
    }
  }
  return { hmacKey, encryptionKey, encryptionKeyVersion, encryptionKeys };
}
