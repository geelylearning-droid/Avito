import { isIP } from "node:net";

/**
 * Until employee authentication, authorization and HTTPS/CSRF protections are
 * wired through every route, Content Studio must remain loopback-only.
 */
export function assertLoopbackBindHost(host: string): void {
  const normalized = host.trim().toLowerCase();
  const ipv4Loopback = isIP(normalized) === 4 && normalized.startsWith("127.");
  const ipv6Loopback = normalized === "::1";
  if (normalized !== "localhost" && !ipv4Loopback && !ipv6Loopback) {
    throw new Error(
      "Content Studio is restricted to loopback until authenticated access and HTTPS protections are enabled. Use 127.0.0.1 or localhost.",
    );
  }
}
