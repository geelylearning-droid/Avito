import type { UUID } from "../../domain/model.js";
import type { GalleryVersion } from "./gallery-engine.js";

export interface GalleryExperiment {
  id: UUID;
  listingId: UUID;
  baselineGalleryId: UUID;
  candidateGalleryId: UUID;
  changedFactor: "COVER" | "ORDER";
}

export function assertGalleryExperiment(
  baseline: GalleryVersion,
  candidate: GalleryVersion,
  factor: GalleryExperiment["changedFactor"],
): void {
  if (factor === "COVER") {
    const sameSet =
      [...baseline.orderedPhotoIds].sort().join("|") === [...candidate.orderedPhotoIds].sort().join("|");
    if (!sameSet || baseline.coverPhotoId === candidate.coverPhotoId) {
      throw new Error("COVER experiment must keep the same photo set and change the cover");
    }
    return;
  }

  if (baseline.coverPhotoId !== candidate.coverPhotoId) {
    throw new Error("ORDER experiment must keep the same cover");
  }
  const sameSet =
    [...baseline.orderedPhotoIds].sort().join("|") === [...candidate.orderedPhotoIds].sort().join("|");
  if (!sameSet) {
    throw new Error("ORDER experiment must keep the same photo set");
  }
  if (baseline.orderedPhotoIds.join("|") === candidate.orderedPhotoIds.join("|")) {
    throw new Error("ORDER experiment must change gallery order");
  }
}
