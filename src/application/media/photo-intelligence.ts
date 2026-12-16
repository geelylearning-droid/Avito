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



export interface PhotoTechnicalPolicy {
  /** Generic editorial baseline; this is not an Avito platform requirement. */
  minimumPixelCount?: number;
  /** Optional application-level upload budget. Omit to avoid a file-size verdict. */
  maximumBytes?: number;
}

export interface PhotoTechnicalReport {
  status: "PASS" | "REVIEW" | "BLOCK";
  pixelCount?: number;
  megapixels?: number;
  aspectRatio?: number;
  fileBytes?: number;
  issues: string[];
  assessmentScope: "METADATA_ONLY";
  limitations: string[];
}

/**
 * Checks only metadata available at upload time. It does not assess sharpness,
 * exposure, composition, room identity, cover suitability or likely CTR.
 */
export function assessPhotoTechnicalQuality(
  photo: PhotoAsset,
  policy: PhotoTechnicalPolicy = {},
): PhotoTechnicalReport {
  const minimumPixelCount = policy.minimumPixelCount ?? 1_000_000;
  const maximumBytes = policy.maximumBytes;
  if (!Number.isSafeInteger(minimumPixelCount) || minimumPixelCount < 1) {
    throw new Error("Invalid minimumPixelCount: expected a positive safe integer");
  }
  if (maximumBytes !== undefined && (!Number.isSafeInteger(maximumBytes) || maximumBytes < 1)) {
    throw new Error("Invalid maximumBytes: expected a positive safe integer");
  }

  const issues: string[] = [];
  let pixelCount: number | undefined;
  let megapixels: number | undefined;
  let aspectRatio: number | undefined;

  if (photo.width === undefined || photo.height === undefined) {
    issues.push("image_dimensions_unavailable");
  } else if (!Number.isSafeInteger(photo.width) || photo.width < 1
    || !Number.isSafeInteger(photo.height) || photo.height < 1) {
    issues.push("invalid_image_dimensions");
  } else {
    pixelCount = photo.width * photo.height;
    if (!Number.isSafeInteger(pixelCount)) {
      pixelCount = undefined;
      issues.push("invalid_image_dimensions");
    } else {
      megapixels = pixelCount / 1_000_000;
      aspectRatio = photo.width / photo.height;
      if (pixelCount < minimumPixelCount) issues.push("low_resolution_for_editorial_use");
    }
  }

  if (photo.bytes === undefined) {
    // File size is optional unless the caller configures an upload budget.
  } else if (!Number.isSafeInteger(photo.bytes) || photo.bytes < 1) {
    issues.push("invalid_file_size");
  } else {
    if (maximumBytes !== undefined && photo.bytes > maximumBytes) {
      issues.push("file_exceeds_configured_upload_budget");
    }
  }

  if (photo.isVisualization) issues.push("visualization_requires_clear_label");

  const blocking = issues.some((issue) =>
    issue === "invalid_image_dimensions" || issue === "invalid_file_size");
  return {
    status: blocking ? "BLOCK" : issues.length ? "REVIEW" : "PASS",
    ...(pixelCount === undefined ? {} : { pixelCount, megapixels, aspectRatio }),
    ...(photo.bytes === undefined ? {} : { fileBytes: photo.bytes }),
    issues,
    assessmentScope: "METADATA_ONLY",
    limitations: [
      "Не оценивает резкость, освещение, композицию и содержание изображения.",
      "Не выбирает обложку и не прогнозирует CTR или позицию объявления.",
      "Порог разрешения — внутренний редакционный ориентир, не требование Avito.",
    ],
  };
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
