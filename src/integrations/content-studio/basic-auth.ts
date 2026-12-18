import { createHash, timingSafeEqual } from "node:crypto";

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** Validates HTTP Basic credentials. The host must terminate HTTPS. */
export function isValidBasicAuth(
  authorization: string | undefined,
  expectedUsername: string,
  expectedPassword: string,
): boolean {
  if (!authorization?.startsWith("Basic ")) return false;
  let decoded: string;
  try {
    decoded = Buffer.from(authorization.slice(6), "base64").toString("utf8");
  } catch {
    return false;
  }
  const separator = decoded.indexOf(":");
  if (separator < 1) return false;
  const username = decoded.slice(0, separator);
  const password = decoded.slice(separator + 1);
  const usernameMatches = timingSafeEqual(digest(username), digest(expectedUsername));
  const passwordMatches = timingSafeEqual(digest(password), digest(expectedPassword));
  return usernameMatches && passwordMatches;
}
