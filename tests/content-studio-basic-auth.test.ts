import test from "node:test";
import assert from "node:assert/strict";
import { isValidBasicAuth, requiresContentStudioAuth } from "../src/integrations/content-studio/basic-auth.js";

const header = (username: string, password: string): string =>
  "Basic " + Buffer.from(username + ":" + password, "utf8").toString("base64");

test("accepts valid Content Studio Basic credentials", () => {
  assert.equal(isValidBasicAuth(header("operator", "a-long-test-password"), "operator", "a-long-test-password"), true);
});

test("rejects a wrong username or password", () => {
  assert.equal(isValidBasicAuth(header("other", "a-long-test-password"), "operator", "a-long-test-password"), false);
  assert.equal(isValidBasicAuth(header("operator", "wrong"), "operator", "a-long-test-password"), false);
});

test("rejects missing, malformed and non-Basic authorization headers", () => {
  assert.equal(isValidBasicAuth(undefined, "operator", "a-long-test-password"), false);
  assert.equal(isValidBasicAuth("Bearer token", "operator", "a-long-test-password"), false);
  assert.equal(isValidBasicAuth("Basic !!!", "operator", "a-long-test-password"), false);
  assert.equal(isValidBasicAuth("Basic " + Buffer.from("missing-separator").toString("base64"), "operator", "a-long-test-password"), false);
});

test("supports colons inside the password", () => {
  assert.equal(isValidBasicAuth(header("operator", "part:two:three"), "operator", "part:two:three"), true);
});

test("requires authentication for production even on loopback behind a reverse proxy", () => {
  assert.equal(requiresContentStudioAuth("127.0.0.1", "production"), true);
  assert.equal(requiresContentStudioAuth("localhost", "production"), true);
  assert.equal(requiresContentStudioAuth("::1", "production"), true);
});

test("requires authentication for non-loopback hosts in every environment", () => {
  assert.equal(requiresContentStudioAuth("0.0.0.0", "development"), true);
  assert.equal(requiresContentStudioAuth("192.0.2.10", undefined), true);
});

test("allows unauthenticated loopback only outside production", () => {
  assert.equal(requiresContentStudioAuth("127.0.0.1", "development"), false);
  assert.equal(requiresContentStudioAuth("localhost", "test"), false);
});
