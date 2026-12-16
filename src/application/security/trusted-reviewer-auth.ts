import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export type ReviewerPermission = "pkp:read" | "pkp:review";

export interface AuthenticatedReviewer {
  subject: string;
  roles: ReadonlySet<ReviewerPermission>;
  propertyIds: ReadonlySet<string>;
  issuer: "trusted_reverse_proxy";
  authenticatedAt: string;
  nonce: string;
}

export interface TrustedReviewerRequest {
  method: string;
  target: string;
  body: Uint8Array;
}

export type TrustedReviewerHeaders = Record<string, string | string[] | undefined>;

export class ReviewerAuthenticationError extends Error {
  constructor(
    public readonly code:
      | "review_auth_not_configured"
      | "review_auth_missing"
      | "review_auth_invalid"
      | "review_auth_expired"
      | "review_auth_forbidden",
    message: string,
  ) {
    super(message);
    this.name = "ReviewerAuthenticationError";
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SUBJECT = /^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,159}$/;
const PERMISSIONS = new Set<ReviewerPermission>(["pkp:read", "pkp:review"]);

function header(headers: TrustedReviewerHeaders, name: string): string | undefined {
  const value = headers[name];
  return typeof value === "string" ? value.trim() : undefined;
}

function canonicalList(value: string): string[] {
  return [...new Set(value.split(",").map((part) => part.trim()).filter(Boolean))].sort();
}

export function trustedReviewerSigningPayload(input: {
  method: string;
  target: string;
  subject: string;
  roles: string;
  properties: string;
  timestamp: string;
  bodySha256: string;
  nonce: string;
}): string {
  return [
    input.method.toUpperCase(),
    input.target,
    input.subject,
    canonicalList(input.roles).join(","),
    canonicalList(input.properties).join(","),
    input.timestamp,
    input.bodySha256.toLowerCase(),
    input.nonce,
  ].join("\n");
}

/**
 * Verify a short-lived HMAC assertion issued by a trusted reverse proxy.
 * The proxy must strip client-supplied x-cs-reviewer-* headers before signing.
 * This module never accepts identity or permissions from request JSON.
 */
export function authenticateTrustedReviewer(
  headers: TrustedReviewerHeaders,
  request: TrustedReviewerRequest,
  secret: string | undefined,
  nowMs = Date.now(),
  maxClockSkewSeconds = 60,
): AuthenticatedReviewer {
  if (!secret?.trim()) {
    throw new ReviewerAuthenticationError(
      "review_auth_not_configured",
      "Trusted reviewer authentication is not configured.",
    );
  }

  const subject = header(headers, "x-cs-reviewer");
  const rolesHeader = header(headers, "x-cs-roles");
  const propertiesHeader = header(headers, "x-cs-properties");
  const timestamp = header(headers, "x-cs-timestamp");
  const bodySha256 = header(headers, "x-cs-body-sha256");
  const signature = header(headers, "x-cs-signature");
  const nonce = header(headers, "x-cs-nonce");

  if (!subject || !rolesHeader || !propertiesHeader || !timestamp || !bodySha256 || !signature || !nonce) {
    throw new ReviewerAuthenticationError("review_auth_missing", "A trusted reviewer assertion is required.");
  }
  if (!SUBJECT.test(subject) || !/^\d{10}$/.test(timestamp) || !/^[a-f0-9]{64}$/i.test(bodySha256) || !/^[a-f0-9]{64}$/i.test(signature) || !UUID.test(nonce)) {
    throw new ReviewerAuthenticationError("review_auth_invalid", "The trusted reviewer assertion is malformed.");
  }

  const issuedAt = Number(timestamp) * 1000;
  if (!Number.isSafeInteger(issuedAt) || Math.abs(nowMs - issuedAt) > maxClockSkewSeconds * 1000) {
    throw new ReviewerAuthenticationError("review_auth_expired", "The trusted reviewer assertion has expired.");
  }

  const roles = canonicalList(rolesHeader);
  const properties = canonicalList(propertiesHeader);
  if (!roles.length || roles.some((role) => !PERMISSIONS.has(role as ReviewerPermission)) ||
      !properties.length || properties.some((propertyId) => !UUID.test(propertyId))) {
    throw new ReviewerAuthenticationError("review_auth_invalid", "The trusted reviewer assertion contains invalid permissions or property scope.");
  }

  const actualBodyHash = createHash("sha256").update(request.body).digest("hex");
  if (actualBodyHash !== bodySha256.toLowerCase()) {
    throw new ReviewerAuthenticationError("review_auth_invalid", "The request body does not match the signed assertion.");
  }

  const payload = trustedReviewerSigningPayload({
    method: request.method,
    target: request.target,
    subject,
    roles: roles.join(","),
    properties: properties.join(","),
    timestamp,
    bodySha256,
    nonce,
  });
  const expected = createHmac("sha256", secret).update(payload).digest();
  const supplied = Buffer.from(signature, "hex");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    throw new ReviewerAuthenticationError("review_auth_invalid", "The trusted reviewer signature is invalid.");
  }

  return {
    subject,
    roles: new Set(roles as ReviewerPermission[]),
    propertyIds: new Set(properties),
    issuer: "trusted_reverse_proxy",
    authenticatedAt: new Date(issuedAt).toISOString(),
    nonce,
  };
}

export function requireReviewerPermission(
  reviewer: AuthenticatedReviewer,
  permission: ReviewerPermission,
  propertyId: string,
): void {
  if (!reviewer.roles.has(permission) || !reviewer.propertyIds.has(propertyId)) {
    throw new ReviewerAuthenticationError(
      "review_auth_forbidden",
      "The reviewer is not authorized for this operation.",
    );
  }
}
