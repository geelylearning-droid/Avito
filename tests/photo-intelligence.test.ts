import assert from "node:assert/strict";
import test from "node:test";
import { assessPhotoQuality, exactPhotoHash, findExactDuplicates } from "../src/application/media/photo-intelligence.js";

test("unverified photo source is blocked", () => {
  const result = assessPhotoQuality({ id: "p1", sha256: "a", width: 1600, height: 1200, sourceVerified: false });
  assert.equal(result.quality, "BLOCK");
});

test("visualization requires review label", () => {
  const result = assessPhotoQuality({
    id: "p1", sha256: "a", width: 1600, height: 1200,
    sourceVerified: true, isVisualization: true, role: "LIVING_ROOM",
  });
  assert.equal(result.quality, "REVIEW");
  assert.ok(result.issues.includes("visualization_requires_label"));
});

test("exact duplicate hashes are grouped", () => {
  const duplicates = findExactDuplicates([
    { id: "a", sha256: "same", width: 1, height: 1, sourceVerified: true },
    { id: "b", sha256: "same", width: 1, height: 1, sourceVerified: true },
    { id: "c", sha256: "other", width: 1, height: 1, sourceVerified: true },
  ]);
  assert.deepEqual(duplicates, [["a", "b"]]);
});

test("exactPhotoHash is stable for identical uploaded bytes", () => {
  const first = exactPhotoHash(new Uint8Array([1, 2, 3, 4]));
  const second = exactPhotoHash(new Uint8Array([1, 2, 3, 4]));
  const different = exactPhotoHash(new Uint8Array([1, 2, 3, 5]));
  assert.equal(first, second);
  assert.notEqual(first, different);
  assert.match(first, /^[a-f0-9]{64}$/);
});
