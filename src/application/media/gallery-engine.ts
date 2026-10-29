import type { UUID } from "../../domain/model.js";
import type { PhotoAssessment, PhotoAsset, PhotoRole } from "./photo-intelligence.js";

export interface GalleryVersion {
  id: UUID;
  propertyId: UUID;
  orderedPhotoIds: UUID[];
  coverPhotoId?: UUID;
  createdAt: string;
  rationale: string[];
}

const rolePriority: PhotoRole[] = [
  "COVER_CANDIDATE",
  "FLOORPLAN",
  "LIVING_ROOM",
  "KITCHEN",
  "BEDROOM",
  "BATHROOM",
  "VIEW",
  "BUILDING",
  "YARD",
  "ENTRANCE",
  "PARKING",
  "INFRASTRUCTURE",
  "MAP",
  "OTHER",
];

function priority(a: PhotoAssessment): number {
  return Math.min(...a.roles.map((role) => rolePriority.indexOf(role)).filter((x) => x >= 0), rolePriority.length);
}

export function buildGallery(
  propertyId: UUID,
  photos: readonly PhotoAsset[],
  assessments: readonly PhotoAssessment[],
  createdAt: string,
): GalleryVersion {
  const byId = new Map(assessments.map((a) => [a.photoId, a]));
  const usable = photos.filter((photo) => {
    const a = byId.get(photo.id);
    return a && !a.duplicateOf && !a.issues.includes("misleading_visual_change");
  });

  usable.sort((left, right) => {
    const a = byId.get(left.id)!;
    const b = byId.get(right.id)!;
    if (priority(a) !== priority(b)) return priority(a) - priority(b);
    return (b.informationScore ?? 0) - (a.informationScore ?? 0);
  });

  const cover = [...usable].sort((left, right) =>
    (byId.get(right.id)?.coverScore ?? 0) - (byId.get(left.id)?.coverScore ?? 0)
  )[0];

  const orderedPhotoIds = cover
    ? [cover.id, ...usable.filter((photo) => photo.id !== cover.id).map((photo) => photo.id)]
    : usable.map((photo) => photo.id);

  return {
    id: crypto.randomUUID(),
    propertyId,
    orderedPhotoIds,
    ...(cover ? { coverPhotoId: cover.id } : {}),
    createdAt,
    rationale: [
      "exact_duplicates_removed",
      "misleading_visual_changes_excluded",
      "role_then_information_order",
      "cover_selected_by_assessed_cover_score_and_placed_first",
    ],
  };
}
