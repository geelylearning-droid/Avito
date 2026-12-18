import { randomBytes, scrypt as scryptCallback, createHash, timingSafeEqual } from "node:crypto";

const SCRYPT_N = 16_384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LENGTH = 64;
const MAX_MEMORY = 64 * 1024 * 1024;
const SALT_LENGTH = 16;
const TOKEN_BYTES = 32;

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, KEY_LENGTH, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
      maxmem: MAX_MEMORY,
    }, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey as Buffer);
    });
  });
}

function safeBufferEqual(left: Buffer, right: Buffer): boolean {
  return left.length === right.length && timingSafeEqual(left, right);
}

export function normalizeEmployeeLogin(login: string): string {
  const normalized = login.trim().toLocaleLowerCase("en-US");
  if (normalized.length < 3 || normalized.length > 80 || !/^[a-z0-9][a-z0-9._@+-]*$/.test(normalized)) {
    throw new Error("Employee login must be 3–80 characters and use Latin letters, digits or . _ @ + -.");
  }
  return normalized;
}

export async function hashEmployeePassword(password: string): Promise<string> {
  if (typeof password !== "string" || password.length < 12 || password.length > 1024) {
    throw new Error("Password must contain between 12 and 1024 characters.");
  }
  const salt = randomBytes(SALT_LENGTH);
  const derived = await deriveKey(password, salt);
  return [
    "scrypt",
    SCRYPT_N,
    SCRYPT_R,
    SCRYPT_P,
    salt.toString("base64url"),
    derived.toString("base64url"),
  ].join("$");
}

export async function verifyEmployeePassword(password: string, encoded: string): Promise<boolean> {
  if (typeof password !== "string" || password.length > 1024 || typeof encoded !== "string" || encoded.length > 512) {
    return false;
  }
  const parts = encoded.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [algorithm, nText, rText, pText, saltText, keyText] = parts;
  if (algorithm !== "scrypt" || nText !== String(SCRYPT_N) || rText !== String(SCRYPT_R) || pText !== String(SCRYPT_P)) {
    return false;
  }
  let salt: Buffer;
  let expected: Buffer;
  try {
    salt = Buffer.from(saltText!, "base64url");
    expected = Buffer.from(keyText!, "base64url");
  } catch {
    return false;
  }
  if (salt.length !== SALT_LENGTH || expected.length !== KEY_LENGTH) return false;
  const actual = await deriveKey(password, salt);
  return safeBufferEqual(actual, expected);
}

/** Returns a 256-bit opaque bearer token. Persist only sha256Hex(token). */
export function createOpaqueSessionToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** Hash opaque session/CSRF tokens before database persistence. */
export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/** Compare a supplied CSRF token to its stored hash without a timing leak. */
export function verifyTokenAgainstHash(token: string, expectedHash: string): boolean {
  if (!token || !/^[0-9a-f]{64}$/.test(expectedHash)) return false;
  const actual = Buffer.from(sha256Hex(token), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return safeBufferEqual(actual, expected);
}
