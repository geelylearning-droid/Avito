import { createHash } from "node:crypto";
import type { UUID } from "../../domain/model.js";

export type PhotoRole =
  | "COVER_CANDIDATE"
  | "FLOORPLAN"
  | "LIVING_ROOM"
  | "KITCHEN"
  | "BEDROOM"
  | "BATHROOM"
  | "VIEW"
  | "BUILDING"
  | "YARD"
  | "ENTRANCE"
  | "PARKING"
  | "INFRASTRUCTURE"
  | "MAP"
  | "OTHER";

export interface PhotoAsset {
  id: UUID;
  propertyId: UUID;
  sourceUri: string;
  sha256?: string;
  width?: number;
  height?: number;
  bytes?: number;
  isVisualization?: boolean;
}

export interface PhotoAssessment {
  photoId: UUID;
  roles: PhotoRole[];
  sharpness?: number;
  brightness?: number;
  informationScore?: number;
  coverScore?: number;
  duplicateOf?: UUID;
  issues: string[];
  modelConfidence?: number;
  /** Advisory text snippets extracted by the vision model; always require operator review. */
  visibleText?: string[];
}

export interface PhotoAnalyzer {
  assess(photo: PhotoAsset): Promise<PhotoAssessment>;
}

export function exactPhotoHash(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function validateAssessment(a: PhotoAssessment): PhotoAssessment {
  const bounded = [
    ["sharpness", a.sharpness],
    ["brightness", a.brightness],
    ["informationScore", a.informationScore],
    ["coverScore", a.coverScore],
    ["modelConfidence", a.modelConfidence],
  ] as const;
  for (const [name, value] of bounded) {
    if (value !== undefined && (!Number.isFinite(value) || value < 0 || value > 1)) {
      throw new Error(`Invalid ${name}: expected 0..1`);
    }
  }
  if (a.roles.length === 0) return { ...a, roles: ["OTHER"] };
  return a;
}


export interface LegacyPhotoCheck {
  id: UUID;
  sha256?: string;
  width?: number;
  height?: number;
  sourceVerified?: boolean;
  isVisualization?: boolean;
  role?: PhotoRole;
}

export function assessPhotoQuality(photo: LegacyPhotoCheck): { quality: "PASS" | "REVIEW" | "BLOCK"; issues: string[] } {
  const issues: string[] = [];
  if (photo.sourceVerified === false) return { quality: "BLOCK", issues: ["unverified_source"] };
  if (photo.isVisualization) issues.push("visualization_requires_label");
  return { quality: issues.length ? "REVIEW" : "PASS", issues };
}

export function findExactDuplicates(
  photos: readonly LegacyPhotoCheck[],
): UUID[][] {
  const groups = new Map<string, UUID[]>();
  for (const photo of photos) {
    if (!photo.sha256) continue;
    const ids = groups.get(photo.sha256) ?? [];
    ids.push(photo.id);
    groups.set(photo.sha256, ids);
  }
  return [...groups.values()].filter((ids) => ids.length > 1);
}
