import assert from "node:assert/strict";
import test from "node:test";
import { buildGallery } from "../src/application/media/gallery-engine.js";

test("duplicates and misleading edits are excluded from gallery", () => {
  const photos = [
    { id: "a", propertyId: "p", sourceUri: "a.jpg" },
    { id: "b", propertyId: "p", sourceUri: "b.jpg" },
    { id: "c", propertyId: "p", sourceUri: "c.jpg" },
  ];
  const assessments = [
    { photoId: "a", roles: ["LIVING_ROOM" as const], coverScore: 0.9, informationScore: 0.8, issues: [] },
    { photoId: "b", roles: ["LIVING_ROOM" as const], duplicateOf: "a", issues: [] },
    { photoId: "c", roles: ["VIEW" as const], issues: ["misleading_visual_change"] },
  ];

  const gallery = buildGallery("p", photos, assessments, "2026-10-29T14:00:00Z");
  assert.deepEqual(gallery.orderedPhotoIds, ["a"]);
  assert.equal(gallery.coverPhotoId, "a");
});

test("floorplan is ordered before room photos when no cover-candidate role exists", () => {
  const photos = [
    { id: "room", propertyId: "p", sourceUri: "room.jpg" },
    { id: "plan", propertyId: "p", sourceUri: "plan.jpg" },
  ];
  const assessments = [
    { photoId: "room", roles: ["LIVING_ROOM" as const], informationScore: 1, issues: [] },
    { photoId: "plan", roles: ["FLOORPLAN" as const], informationScore: 0.5, issues: [] },
  ];

  const gallery = buildGallery("p", photos, assessments, "2026-10-29T14:00:00Z");
  assert.deepEqual(gallery.orderedPhotoIds, ["plan", "room"]);
});


test("selected cover is physically first in ordered gallery", () => {
  const photos = [
    { id: "room", propertyId: "p", sourceUri: "room.jpg" },
    { id: "cover", propertyId: "p", sourceUri: "cover.jpg" },
  ];
  const assessments = [
    { photoId: "room", roles: ["LIVING_ROOM" as const], coverScore: 0.2, informationScore: 1, issues: [] },
    { photoId: "cover", roles: ["LIVING_ROOM" as const], coverScore: 0.95, informationScore: 0.1, issues: [] },
  ];
  const gallery = buildGallery("p", photos, assessments, "2026-10-29T14:00:00Z");
  assert.equal(gallery.coverPhotoId, "cover");
  assert.equal(gallery.orderedPhotoIds[0], "cover");
});
