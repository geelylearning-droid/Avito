import test from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import {
  authenticateTrustedReviewer,
  requireReviewerPermission,
  ReviewerAuthenticationError,
  trustedReviewerSigningPayload,
} from "../src/application/security/trusted-reviewer-auth.js";

const secret = "test-only-shared-secret";
const propertyId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const body = Buffer.from(JSON.stringify({ decision: "confirm", note: "Checked against source document" }));
const now = 1_800_000_000_000;

function signedHeaders(overrides: Record<string, string> = {}) {
  const values = {
    nonce: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    subject: "employee-42",
    roles: "pkp:read,pkp:review",
    properties: propertyId,
    timestamp: String(Math.floor(now / 1000)),
    bodySha256: createHash("sha256").update(body).digest("hex"),
  };
  const payload = trustedReviewerSigningPayload({
    method: "POST",
    target: "/api/pkp/facts/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/review",
    subject: values.subject,
    roles: values.roles,
    properties: values.properties,
    timestamp: values.timestamp,
    bodySha256: values.bodySha256,
    nonce: values.nonce,
  });
  const signature = createHmac("sha256", secret).update(payload).digest("hex");
  return {
    "x-cs-reviewer": values.subject,
    "x-cs-roles": values.roles,
    "x-cs-properties": values.properties,
    "x-cs-timestamp": values.timestamp,
    "x-cs-body-sha256": values.bodySha256,
    "x-cs-signature": signature,
    "x-cs-nonce": values.nonce,
    ...overrides,
  };
}

const request = {
  method: "POST",
  target: "/api/pkp/facts/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/review",
  body,
};

test("trusted reviewer assertion authenticates a scoped employee", () => {
  const reviewer = authenticateTrustedReviewer(signedHeaders(), request, secret, now);
  assert.equal(reviewer.subject, "employee-42");
  assert.equal(reviewer.issuer, "trusted_reverse_proxy");
  assert.ok(reviewer.roles.has("pkp:review"));
  assert.ok(reviewer.propertyIds.has(propertyId));
  requireReviewerPermission(reviewer, "pkp:review", propertyId);
});

test("missing secret fails closed", () => {
  assert.throws(
    () => authenticateTrustedReviewer(signedHeaders(), request, undefined, now),
    (error) => error instanceof ReviewerAuthenticationError && error.code === "review_auth_not_configured",
  );
});

test("missing assertion fails closed", () => {
  assert.throws(
    () => authenticateTrustedReviewer({}, request, secret, now),
    (error) => error instanceof ReviewerAuthenticationError && error.code === "review_auth_missing",
  );
});

test("invalid signature is rejected", () => {
  assert.throws(
    () => authenticateTrustedReviewer(signedHeaders({ "x-cs-signature": "0".repeat(64) }), request, secret, now),
    (error) => error instanceof ReviewerAuthenticationError && error.code === "review_auth_invalid",
  );
});

test("stale assertion is rejected", () => {
  assert.throws(
    () => authenticateTrustedReviewer(signedHeaders(), request, secret, now + 61_000),
    (error) => error instanceof ReviewerAuthenticationError && error.code === "review_auth_expired",
  );
});

test("request body tampering is rejected", () => {
  assert.throws(
    () => authenticateTrustedReviewer(signedHeaders(), { ...request, body: Buffer.from("tampered") }, secret, now),
    (error) => error instanceof ReviewerAuthenticationError && error.code === "review_auth_invalid",
  );
});

test("method and target are cryptographically bound", () => {
  assert.throws(
    () => authenticateTrustedReviewer(signedHeaders(), { ...request, method: "GET" }, secret, now),
    (error) => error instanceof ReviewerAuthenticationError && error.code === "review_auth_invalid",
  );
  assert.throws(
    () => authenticateTrustedReviewer(signedHeaders(), { ...request, target: "/api/pkp/facts?propertyId=" + propertyId }, secret, now),
    (error) => error instanceof ReviewerAuthenticationError && error.code === "review_auth_invalid",
  );
});

test("a reviewer cannot access an unassigned property or permission", () => {
  const reviewer = authenticateTrustedReviewer(signedHeaders(), request, secret, now);
  assert.throws(() => requireReviewerPermission(reviewer, "pkp:review", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"));
  assert.throws(() => requireReviewerPermission({ ...reviewer, roles: new Set(["pkp:read"]) }, "pkp:review", propertyId));
});

test("unknown roles and malformed property scopes are rejected", () => {
  assert.throws(
    () => authenticateTrustedReviewer(signedHeaders({ "x-cs-roles": "admin" }), request, secret, now),
    (error) => error instanceof ReviewerAuthenticationError && error.code === "review_auth_invalid",
  );
  assert.throws(
    () => authenticateTrustedReviewer(signedHeaders({ "x-cs-properties": "*" }), request, secret, now),
    (error) => error instanceof ReviewerAuthenticationError && error.code === "review_auth_invalid",
  );
});
