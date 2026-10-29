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
