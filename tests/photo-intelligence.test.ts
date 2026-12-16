import assert from "node:assert/strict";
import test from "node:test";
import { assessPhotoQuality, assessPhotoTechnicalQuality, findExactDuplicates } from "../src/application/media/photo-intelligence.js";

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

test("technical intake reports resolution from metadata without claiming visual quality", () => {
  const result = assessPhotoTechnicalQuality({
    id: "p1", propertyId: "property-1", sourceUri: "property-1/p1.jpg",
    width: 1600, height: 1200, bytes: 450_000,
  });
  assert.equal(result.status, "PASS");
  assert.equal(result.pixelCount, 1_920_000);
  assert.equal(result.megapixels, 1.92);
  assert.equal(result.assessmentScope, "METADATA_ONLY");
  assert.ok(result.limitations.some((item) => item.includes("не требование Avito")));
});

test("low-resolution photo is sent for review, not blocked as an Avito violation", () => {
  const result = assessPhotoTechnicalQuality({
    id: "p1", propertyId: "property-1", sourceUri: "property-1/p1.jpg",
    width: 800, height: 600, bytes: 90_000,
  });
  assert.equal(result.status, "REVIEW");
  assert.ok(result.issues.includes("low_resolution_for_editorial_use"));
});

test("missing dimensions remain unknown and do not become zero", () => {
  const result = assessPhotoTechnicalQuality({
    id: "p1", propertyId: "property-1", sourceUri: "property-1/p1.jpg",
  });
  assert.equal(result.status, "REVIEW");
  assert.equal(result.pixelCount, undefined);
  assert.ok(result.issues.includes("image_dimensions_unavailable"));
});

test("invalid image metadata blocks technical assessment", () => {
  const result = assessPhotoTechnicalQuality({
    id: "p1", propertyId: "property-1", sourceUri: "property-1/p1.jpg",
    width: 0, height: 1200,
  });
  assert.equal(result.status, "BLOCK");
  assert.ok(result.issues.includes("invalid_image_dimensions"));
});

test("configured upload budget is optional and visualization still requires a label", () => {
  const result = assessPhotoTechnicalQuality({
    id: "p1", propertyId: "property-1", sourceUri: "property-1/p1.jpg",
    width: 1600, height: 1200, bytes: 2_000_000, isVisualization: true,
  }, { maximumBytes: 1_000_000 });
  assert.equal(result.status, "REVIEW");
  assert.ok(result.issues.includes("file_exceeds_configured_upload_budget"));
  assert.ok(result.issues.includes("visualization_requires_clear_label"));
});

test("technical policy rejects invalid configured thresholds", () => {
  const photo = { id: "p1", propertyId: "property-1", sourceUri: "property-1/p1.jpg", width: 1600, height: 1200 };
  assert.throws(() => assessPhotoTechnicalQuality(photo, { minimumPixelCount: 0 }), /minimumPixelCount/);
  assert.throws(() => assessPhotoTechnicalQuality(photo, { maximumBytes: -1 }), /maximumBytes/);
});
