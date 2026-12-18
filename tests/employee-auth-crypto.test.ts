import test from "node:test";
import assert from "node:assert/strict";
import {
  createOpaqueSessionToken,
  hashEmployeePassword,
  normalizeEmployeeLogin,
  sha256Hex,
  verifyEmployeePassword,
  verifyTokenAgainstHash,
} from "../src/application/auth/employee-auth-crypto.js";

test("employee logins are normalized and bounded", () => {
  assert.equal(normalizeEmployeeLogin("  Sales.Manager@EXAMPLE  "), "sales.manager@example");
  assert.throws(() => normalizeEmployeeLogin("ab"));
  assert.throws(() => normalizeEmployeeLogin("Имя"));
});

test("password hashes use unique salts and verify without storing plaintext", async () => {
  const first = await hashEmployeePassword("correct horse battery staple");
  const second = await hashEmployeePassword("correct horse battery staple");
  assert.notEqual(first, second);
  assert.match(first, /^scrypt\$16384\$8\$1\$/);
  assert.equal(first.includes("correct horse battery staple"), false);
  assert.equal(await verifyEmployeePassword("correct horse battery staple", first), true);
  assert.equal(await verifyEmployeePassword("incorrect password", first), false);
  assert.equal(await verifyEmployeePassword("correct horse battery staple", "invalid"), false);
});

test("password policy rejects weak and oversized passwords", async () => {
  await assert.rejects(() => hashEmployeePassword("short"));
  await assert.rejects(() => hashEmployeePassword("x".repeat(1025)));
});

test("opaque tokens are random, URL-safe and persisted only as hashes", () => {
  const first = createOpaqueSessionToken();
  const second = createOpaqueSessionToken();
  assert.match(first, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(first, second);
  const digest = sha256Hex(first);
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.equal(digest.includes(first), false);
  assert.equal(verifyTokenAgainstHash(first, digest), true);
  assert.equal(verifyTokenAgainstHash(second, digest), false);
  assert.equal(verifyTokenAgainstHash(first, "bad-hash"), false);
});
