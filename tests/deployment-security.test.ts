import test from "node:test";
import assert from "node:assert/strict";
import { assertLoopbackBindHost } from "../src/application/auth/deployment-security.js";

test("Content Studio permits loopback-only bind addresses", () => {
  assert.doesNotThrow(() => assertLoopbackBindHost("127.0.0.1"));
  assert.doesNotThrow(() => assertLoopbackBindHost("127.42.0.9"));
  assert.doesNotThrow(() => assertLoopbackBindHost("::1"));
  assert.doesNotThrow(() => assertLoopbackBindHost("localhost"));
});

test("Content Studio rejects network-exposed bind addresses until auth is complete", () => {
  for (const host of ["0.0.0.0", "::", "192.168.1.10", "10.0.0.2", "example.com"]) {
    assert.throws(() => assertLoopbackBindHost(host), /restricted to loopback/);
  }
});
