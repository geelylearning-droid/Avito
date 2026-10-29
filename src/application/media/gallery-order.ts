import type { UUID } from "../../domain/model.js";
import type { PhotoRole } from "./photo-intelligence.js";

export interface PhotoObservation {
  id: UUID;
  role?: PhotoRole;
}

const rolePriority: Record<PhotoRole, number> = {
  COVER_CANDIDATE: 0, FLOORPLAN: 1, LIVING_ROOM: 2, KITCHEN: 3, BEDROOM: 4, BATHROOM: 5,
  VIEW: 6, BUILDING: 7, YARD: 8, ENTRANCE: 9, PARKING: 10, INFRASTRUCTURE: 11, MAP: 12, OTHER: 13,
};

export interface GalleryVersion {
  id: UUID;
  listingId: UUID;
  photoIds: UUID[];
  coverPhotoId?: UUID;
  createdAt: string;
  rationale: string;
}

export function orderGallery(photos: readonly PhotoObservation[]): UUID[] {
  return [...photos]
    .sort((a, b) => rolePriority[a.role ?? "OTHER"] - rolePriority[b.role ?? "OTHER"])
    .map((photo) => photo.id);
}

export function createGalleryVersion(
  id: UUID,
  listingId: UUID,
  photos: readonly PhotoObservation[],
  createdAt: string,
): GalleryVersion {
  const photoIds = orderGallery(photos);
  const cover = photos.find((photo) => photo.role === "COVER_CANDIDATE")?.id ?? photoIds[0];
  return {
    id, listingId, photoIds, ...(cover ? { coverPhotoId: cover } : {}),
    createdAt, rationale: "role_based_order_v1_hypothesis",
  };
}
