import test from "node:test";
import assert from "node:assert/strict";
import { isValidBasicAuth } from "../src/integrations/content-studio/basic-auth.js";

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
