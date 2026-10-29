import type { UUID } from "../../domain/model.js";
import type { GalleryVersion } from "./gallery-order.js";

export interface CoverExperiment {
  id: UUID;
  listingId: UUID;
  baselineGalleryId: UUID;
  candidateGalleryId: UUID;
  baselineCoverId: UUID;
  candidateCoverId: UUID;
  primaryMetric: "IMPRESSION_TO_VIEW";
}

export function createCoverExperiment(id: UUID, baseline: GalleryVersion, candidate: GalleryVersion): CoverExperiment {
  if (baseline.listingId !== candidate.listingId) throw new Error("Gallery listing mismatch");
  if (!baseline.coverPhotoId || !candidate.coverPhotoId) throw new Error("Both galleries need a cover");
  if (baseline.coverPhotoId === candidate.coverPhotoId) throw new Error("Cover experiment must change cover");

  const baselineRest = baseline.photoIds.filter((id) => id !== baseline.coverPhotoId);
  const candidateRest = candidate.photoIds.filter((id) => id !== candidate.coverPhotoId);
  if (baselineRest.length !== candidateRest.length || baselineRest.some((id, i) => candidateRest[i] !== id)) {
    throw new Error("Cover experiment must change only the cover");
  }

  return {
    id, listingId: baseline.listingId, baselineGalleryId: baseline.id, candidateGalleryId: candidate.id,
    baselineCoverId: baseline.coverPhotoId, candidateCoverId: candidate.coverPhotoId,
    primaryMetric: "IMPRESSION_TO_VIEW",
  };
}
