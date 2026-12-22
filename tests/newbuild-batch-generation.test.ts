import test from "node:test";
import assert from "node:assert/strict";
import {
  generateNewBuildBatch,
  newBuildBatchIdempotencyKey,
} from "../src/application/content/newbuild-batch-generation.js";

test("batch generation runs unique lots independently with bounded concurrency", async () => {
  let active = 0;
  let maximumActive = 0;
  const generated: string[] = [];
  const persisted: string[] = [];

  const result = await generateNewBuildBatch({
    passportId: "passport-1",
    passportVersion: 3,
    constructionStage: "UNDER_CONSTRUCTION",
    selectedLotIds: ["lot-1", "lot-2", "lot-1", "lot-3", "lot-4"],
    concurrency: 2,
    generateLot: async (lotId) => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      await new Promise((resolve) => setTimeout(resolve, lotId === "lot-1" ? 8 : 2));
      generated.push(lotId);
      active -= 1;
      return { lotId, status: lotId === "lot-4" ? "BLOCKED" : "READY" };
    },
    persistLot: async ({ lotId }) => { persisted.push(lotId); },
    isBlocked: (value) => value.status === "BLOCKED",
  });

  assert.equal(result.requestedCount, 5);
  assert.equal(result.uniqueCount, 4);
  assert.equal(maximumActive, 2);
  assert.deepEqual(new Set(generated), new Set(["lot-1", "lot-2", "lot-3", "lot-4"]));
  assert.deepEqual(new Set(persisted), new Set(generated));
  assert.deepEqual(result.results.map((item) => item.lotId), ["lot-1", "lot-1", "lot-2", "lot-3", "lot-4"]);
  assert.equal(result.results[0]?.status, "GENERATED");
  assert.equal(result.results[1]?.status, "SKIPPED_DUPLICATE_INPUT");
  assert.deepEqual(result.summary, {
    GENERATED: 3,
    BLOCKED: 1,
    FAILED: 0,
    SKIPPED_ALREADY_COMPLETED: 0,
    SKIPPED_ALREADY_CLAIMED: 0,
    SKIPPED_DUPLICATE_INPUT: 1,
  });
});

test("resume skips persisted successes and blocked results, but retries failures", async () => {
  const passportId = "passport-2";
  const passportVersion = 4;
  const constructionStage = "COMMISSIONED";
  const checkpoint = (lotId: string, status: "GENERATED" | "BLOCKED" | "FAILED") => ({
    lotId,
    status,
    idempotencyKey: newBuildBatchIdempotencyKey(passportId, passportVersion, lotId, constructionStage),
  });
  const called: string[] = [];

  const result = await generateNewBuildBatch({
    passportId,
    passportVersion,
    constructionStage,
    selectedLotIds: ["lot-1", "lot-2", "lot-3"],
    previousResults: [
      checkpoint("lot-1", "GENERATED"),
      checkpoint("lot-2", "BLOCKED"),
      checkpoint("lot-3", "FAILED"),
    ],
    generateLot: async (lotId) => {
      called.push(lotId);
      return { lotId };
    },
    persistLot: async () => {},
  });

  assert.deepEqual(called, ["lot-3"]);
  assert.deepEqual(result.summary, {
    GENERATED: 1,
    BLOCKED: 0,
    FAILED: 0,
    SKIPPED_ALREADY_COMPLETED: 2,
    SKIPPED_ALREADY_CLAIMED: 0,
    SKIPPED_DUPLICATE_INPUT: 0,
  });
});

test("a lot is not complete if persistence fails; failure remains retryable", async () => {
  const result = await generateNewBuildBatch({
    passportId: "passport-3",
    passportVersion: 1,
    constructionStage: "PLANNED",
    selectedLotIds: ["lot-1"],
    generateLot: async () => ({ title: "draft" }),
    persistLot: async () => { throw new Error("database unavailable"); },
  });

  assert.equal(result.results[0]?.status, "FAILED");
  assert.equal(result.results[0]?.error, "database unavailable");
});

test("idempotency key changes when passport version or lot changes", () => {
  const base = newBuildBatchIdempotencyKey("passport", 1, "lot-1", "PLANNED");
  assert.notEqual(base, newBuildBatchIdempotencyKey("passport", 2, "lot-1", "PLANNED"));
  assert.notEqual(base, newBuildBatchIdempotencyKey("passport", 1, "lot-2", "PLANNED"));
  assert.notEqual(base, newBuildBatchIdempotencyKey("passport", 1, "lot-1", "COMMISSIONED"));
});

test("batch rejects invalid sizes, concurrency and blank lot IDs", async () => {
  const base = {
    passportId: "passport",
    passportVersion: 1,
    constructionStage: "PLANNED",
    generateLot: async () => ({}),
    persistLot: async () => {},
  };
  await assert.rejects(() => generateNewBuildBatch({ ...base, selectedLotIds: [] }), /between 1 and 500/);
  await assert.rejects(() => generateNewBuildBatch({ ...base, selectedLotIds: ["lot"], concurrency: 9 }), /concurrency/);
  await assert.rejects(() => generateNewBuildBatch({ ...base, selectedLotIds: [" "] }), /non-empty/);
  await assert.rejects(() => generateNewBuildBatch({ ...base, selectedLotIds: Array.from({ length: 501 }, (_, i) => "lot-" + i) }), /between 1 and 500/);
});

test("a throwing blocked-result predicate does not persist a lot reported as failed", async () => {
  let persisted = 0;
  const result = await generateNewBuildBatch({
    passportId: "passport-4",
    passportVersion: 1,
    constructionStage: "PLANNED",
    selectedLotIds: ["lot-1"],
    generateLot: async () => ({ title: "draft" }),
    persistLot: async () => { persisted += 1; },
    isBlocked: () => { throw new Error("classifier unavailable"); },
  });

  assert.equal(persisted, 0);
  assert.equal(result.results[0]?.status, "FAILED");
  assert.equal(result.results[0]?.error, "classifier unavailable");
});

test("batch persistence receives final status and failure checkpoints are durable", async () => {
  const persistedStatuses: string[] = [];
  const failures: string[] = [];
  const result = await generateNewBuildBatch({
    passportId: "passport-5",
    passportVersion: 1,
    constructionStage: "PLANNED",
    selectedLotIds: ["lot-generated", "lot-blocked", "lot-failed"],
    generateLot: async (lotId) => {
      if (lotId === "lot-failed") throw new Error("model timeout");
      return { lotId, blocked: lotId === "lot-blocked" };
    },
    isBlocked: (value) => value.blocked,
    persistLot: async ({ lotId, status }) => { persistedStatuses.push(lotId + ":" + status); },
    recordFailure: async ({ lotId, error }) => { failures.push(lotId + ":" + error); },
  });

  assert.deepEqual(persistedStatuses.sort(), ["lot-blocked:BLOCKED", "lot-generated:GENERATED"]);
  assert.deepEqual(failures, ["lot-failed:model timeout"]);
  assert.equal(result.summary.GENERATED, 1);
  assert.equal(result.summary.BLOCKED, 1);
  assert.equal(result.summary.FAILED, 1);
});

test("failure checkpoint persistence errors remain visible in the failed lot result", async () => {
  const result = await generateNewBuildBatch({
    passportId: "passport-6",
    passportVersion: 1,
    constructionStage: "PLANNED",
    selectedLotIds: ["lot-1"],
    generateLot: async () => { throw new Error("generation failed"); },
    persistLot: async () => {},
    recordFailure: async () => { throw new Error("checkpoint database unavailable"); },
  });

  assert.equal(result.results[0]?.status, "FAILED");
  assert.match(result.results[0]?.error ?? "", /generation failed/);
  assert.match(result.results[0]?.error ?? "", /checkpoint database unavailable/);
});


test("batch orchestration skips lots already claimed by another worker", async () => {
  const generated: string[] = [];
  const result = await generateNewBuildBatch({
    passportId: "passport-claim",
    passportVersion: 1,
    constructionStage: "PLANNED",
    selectedLotIds: ["lot-active", "lot-free"],
    claimLot: async ({ lotId }) => lotId !== "lot-active",
    generateLot: async (lotId) => { generated.push(lotId); return { lotId }; },
    persistLot: async () => {},
  });
  assert.deepEqual(generated, ["lot-free"]);
  assert.equal(result.summary.SKIPPED_ALREADY_CLAIMED, 1);
  assert.equal(result.results.find((item) => item.lotId === "lot-active")?.status, "SKIPPED_ALREADY_CLAIMED");
});

test("batch orchestration passes the claimed lease token to generation and persistence", async () => {
  const events: string[] = [];
  const result = await generateNewBuildBatch({
    passportId: "passport-lease-token",
    passportVersion: 1,
    constructionStage: "PLANNED",
    selectedLotIds: ["lot-1"],
    claimLot: async () => "lease-attempt-1",
    generateLot: async (_lotId, leaseToken) => {
      events.push("generate:" + leaseToken);
      return { title: "draft" };
    },
    persistLot: async ({ leaseToken }) => {
      events.push("persist:" + leaseToken);
    },
  });
  assert.deepEqual(events, ["generate:lease-attempt-1", "persist:lease-attempt-1"]);
  assert.equal(result.summary.GENERATED, 1);
});

test("lease heartbeat resources are released only after success or failure checkpointing", async () => {
  const events: string[] = [];
  await generateNewBuildBatch({
    passportId: "passport-release",
    passportVersion: 1,
    constructionStage: "PLANNED",
    selectedLotIds: ["lot-success", "lot-failure"],
    concurrency: 1,
    claimLot: async ({ lotId }) => "lease-" + lotId,
    generateLot: async (lotId) => {
      events.push("generate:" + lotId);
      if (lotId === "lot-failure") throw new Error("model failed");
      return { lotId };
    },
    persistLot: async ({ lotId }) => { events.push("persist:" + lotId); },
    recordFailure: async ({ lotId }) => { events.push("failure:" + lotId); },
    releaseLot: ({ lotId }) => { events.push("release:" + lotId); },
  });
  assert.deepEqual(events, [
    "generate:lot-success", "persist:lot-success", "release:lot-success",
    "generate:lot-failure", "failure:lot-failure", "release:lot-failure",
  ]);
});

test("lot idempotency key includes buyer generation context", () => {
  const base = newBuildBatchIdempotencyKey("passport", 1, "lot-1", "PLANNED", "context-a");
  assert.notEqual(base, newBuildBatchIdempotencyKey("passport", 1, "lot-1", "PLANNED", "context-b"));
});


test("batch generation processes the full 500-lot upper bound with bounded concurrency", async () => {
  const lotIds = Array.from({ length: 500 }, (_, index) => "lot-" + String(index + 1).padStart(3, "0"));
  let active = 0;
  let maximumActive = 0;
  let generated = 0;
  let persisted = 0;
  const result = await generateNewBuildBatch({
    passportId: "passport-500",
    passportVersion: 9,
    constructionStage: "UNDER_CONSTRUCTION",
    selectedLotIds: lotIds,
    concurrency: 4,
    generateLot: async (lotId) => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      generated += 1;
      await Promise.resolve();
      active -= 1;
      return { lotId };
    },
    persistLot: async () => { persisted += 1; },
  });
  assert.equal(result.requestedCount, 500);
  assert.equal(result.uniqueCount, 500);
  assert.equal(generated, 500);
  assert.equal(persisted, 500);
  assert.equal(maximumActive, 4);
  assert.equal(result.summary.GENERATED, 500);
  assert.equal(result.summary.FAILED, 0);
});
