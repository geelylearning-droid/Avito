import assert from "node:assert/strict";
import test from "node:test";
import { HostRateLimiter } from "../src/integrations/property-collector/host-rate-limiter.js";

test("throttles repeated requests per hostname and reports retry delay", () => {
  const limiter = new HostRateLimiter({ minIntervalMs: 1_000, maxConcurrentPerHost: 1 });
  const first = limiter.acquire("Developer.Example.", 10_000);
  assert.equal(first.acquired, true);
  if (!first.acquired) return;

  const second = limiter.acquire("developer.example", 10_001);
  assert.equal(second.acquired, false);
  if (second.acquired) return;
  assert.equal(second.retryAfterMs, 999);

  first.lease.release();
  const third = limiter.acquire("developer.example", 10_999);
  assert.equal(third.acquired, false);
  if (third.acquired) return;
  assert.equal(third.retryAfterMs, 1);

  const fourth = limiter.acquire("developer.example", 11_000);
  assert.equal(fourth.acquired, true);
  if (fourth.acquired) fourth.lease.release();
});

test("keeps independent host budgets and enforces the concurrent request cap", () => {
  const limiter = new HostRateLimiter({ minIntervalMs: 0, maxConcurrentPerHost: 2 });
  const first = limiter.acquire("one.example", 1_000);
  const second = limiter.acquire("one.example", 1_000);
  const third = limiter.acquire("one.example", 1_000);
  const otherHost = limiter.acquire("two.example", 1_000);

  assert.equal(first.acquired, true);
  assert.equal(second.acquired, true);
  assert.equal(third.acquired, false);
  assert.equal(otherHost.acquired, true);

  if (first.acquired) first.lease.release();
  if (second.acquired) second.lease.release();
  if (otherHost.acquired) otherHost.lease.release();
});

test("releases a host lease exactly once", () => {
  const limiter = new HostRateLimiter({ minIntervalMs: 0, maxConcurrentPerHost: 1 });
  const lease = limiter.acquire("developer.example", 5_000);
  assert.equal(lease.acquired, true);
  if (!lease.acquired) return;
  lease.lease.release();
  lease.lease.release();

  const next = limiter.acquire("developer.example", 5_000);
  assert.equal(next.acquired, true);
  if (next.acquired) next.lease.release();
});

test("rejects invalid limiter configuration and blank hostnames", () => {
  assert.throws(() => new HostRateLimiter({ minIntervalMs: -1 }));
  assert.throws(() => new HostRateLimiter({ maxConcurrentPerHost: 0 }));
  assert.throws(() => new HostRateLimiter().acquire(" "));
});
