import type { PhotoAssessment, PhotoRole } from "../media/photo-intelligence.js";
import type { MediaQualityAssessment } from "./media-quality-analyzer.js";
import { planNewBuildGallery, type NewBuildGalleryPlan } from "./newbuild-gallery-planner.js";
import { checkNewBuildMediaText, type NewBuildMediaTextCheck } from "./newbuild-media-text-check.js";
import type {
  NewBuildConstructionStage,
  NewBuildFact,
  NewBuildIntakeProfile,
  NewBuildListingScope,
  NewBuildMediaItem,
} from "./newbuild-intake.js";

const scopes: NewBuildListingScope[] = ["LOT", "COMPLEX_CARD", "MULTI_LOT_SERIES"];
const stages: NewBuildConstructionStage[] = ["PLANNED", "UNDER_CONSTRUCTION", "COMMISSIONED", "UNKNOWN"];
const mediaKinds: NewBuildMediaItem["kind"][] = [
  "UNIT_PLAN", "TYPICAL_PLAN", "MASTER_PLAN", "REAL_INTERIOR", "SHOWROOM", "VISUALIZATION",
  "REAL_FACADE", "REAL_LOBBY", "REAL_COURTYARD", "REAL_VIEW", "CONSTRUCTION_PROGRESS",
  "LOCATION", "INFOGRAPHIC", "VIDEO", "OTHER",
];

export interface NewBuildStudioInput {
  city: string;
  complexName: string;
  listingScope: string;
  constructionStage: string;
  lotId?: string;
  complexFacts?: string;
  seriesLotsJson?: string;
  media?: unknown;
  assessments?: unknown;
}

export interface NewBuildStudioFactInput {
  key: string;
  value: string | number;
  verified: boolean;
  checkedAt?: string;
  checkedBy?: string;
  checkEvidenceReference?: string;
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function parseFacts(value: string | undefined, scope: "LOT" | "COMPLEX"): NewBuildFact[] {
  return (value ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 30)
    .map((line, index) => ({ key: scope.toLowerCase() + "Fact" + (index + 1), value: line, scope, verified: true }));
}

function mediaItem(value: unknown): NewBuildMediaItem {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Некорректные метаданные фотографии.");
  const item = value as Record<string, unknown>;
  const kind = text(item.kind) as NewBuildMediaItem["kind"];
  const subjectScope = text(item.subjectScope) as NewBuildMediaItem["subjectScope"];
  const source = text(item.source) as NewBuildMediaItem["source"];
  const rights = text(item.rights) as NewBuildMediaItem["rights"];
  if (!text(item.id) || !mediaKinds.includes(kind)) throw new Error("У фотографии должны быть ID и корректный тип материала.");
  if (!["LOT", "COMPLEX", "LOCATION", "OTHER"].includes(subjectScope)) throw new Error("Укажите уровень, к которому относится фотография.");
  if (!["OPERATOR_UPLOAD", "DEVELOPER", "AGENCY", "UNKNOWN"].includes(source)) throw new Error("Укажите источник фотографии.");
  if (!["CONFIRMED", "PENDING", "DENIED", "UNKNOWN"].includes(rights)) throw new Error("Укажите статус прав на фотографию.");
  const isVisualization = item.isVisualization === true;
  return {
    id: text(item.id), name: text(item.name, "Материал"),
    kind, subjectScope,
    ...(text(item.lotId) ? { lotId: text(item.lotId) } : {}),
    source, rights,
    ...(text(item.sourceReference) ? { sourceReference: text(item.sourceReference) } : {}),
    ...(text(item.capturedAt) ? { capturedAt: text(item.capturedAt) } : {}),
    isVisualization,
    ...(text(item.displayLabel) ? { displayLabel: text(item.displayLabel) } : {}),
  };
}

function roleFor(kind: NewBuildMediaItem["kind"]): PhotoRole {
  switch (kind) {
    case "UNIT_PLAN":
    case "TYPICAL_PLAN":
    case "MASTER_PLAN": return "FLOORPLAN";
    case "REAL_INTERIOR":
    case "SHOWROOM": return "LIVING_ROOM";
    case "REAL_FACADE": return "BUILDING";
    case "REAL_COURTYARD": return "YARD";
    case "REAL_LOBBY": return "ENTRANCE";
    case "REAL_VIEW": return "VIEW";
    case "LOCATION": return "MAP";
    case "CONSTRUCTION_PROGRESS": return "BUILDING";
    case "VIDEO": return "OTHER";
    default: return "OTHER";
  }
}

function photoAssessment(value: unknown): PhotoAssessment {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Некорректный результат анализа фотографии.");
  const item = value as Record<string, unknown>;
  const mediaId = text(item.mediaId);
  const assessment = item.assessment as MediaQualityAssessment | undefined;
  if (!mediaId || !assessment || typeof assessment !== "object") throw new Error("Результат анализа фотографии не связан с материалом.");
  const issues: string[] = [];
  if (assessment.hasWatermark) issues.push("watermark_detected");
  if (assessment.hasTextOverlay) issues.push("text_overlay_detected");
  const kind = text(item.kind) as NewBuildMediaItem["kind"];
  const expectedScene = kind === "UNIT_PLAN" || kind === "TYPICAL_PLAN" ? "FLOORPLAN"
    : ["REAL_INTERIOR", "SHOWROOM"].includes(kind) ? "INTERIOR"
    : ["REAL_FACADE", "REAL_COURTYARD", "REAL_VIEW", "CONSTRUCTION_PROGRESS"].includes(kind) ? "EXTERIOR"
    : undefined;
  if (expectedScene && assessment.scene && assessment.scene !== expectedScene) issues.push("media_kind_scene_mismatch");
  return {
    photoId: mediaId,
    roles: [roleFor(kind)],
    informationScore: assessment.informationScore,
    coverScore: assessment.attractivenessScore,
    ...(assessment.visibleText !== undefined ? { visibleText: assessment.visibleText } : {}),
    ...(typeof item.duplicateOf === "string" ? { duplicateOf: item.duplicateOf } : {}),
    issues,
  };
}

export function buildNewBuildStudioReview(
  input: NewBuildStudioInput,
  lotFacts: readonly NewBuildStudioFactInput[],
): { profile: NewBuildIntakeProfile; gallery: NewBuildGalleryPlan; assessments: PhotoAssessment[]; mediaTextReview: NewBuildMediaTextCheck[] } {

  const listingScope = text(input.listingScope) as NewBuildListingScope;
  const constructionStage = text(input.constructionStage) as NewBuildConstructionStage;
  if (!scopes.includes(listingScope)) throw new Error("Выберите область объявления для новостройки.");
  if (!stages.includes(constructionStage)) throw new Error("Выберите стадию строительства.");
  const lotId = text(input.lotId, "lot-1");
  let lots: NewBuildIntakeProfile["lots"];
  if (listingScope === "COMPLEX_CARD") {
    lots = [];
  } else if (listingScope === "MULTI_LOT_SERIES") {
    let parsed: unknown;
    try { parsed = JSON.parse(input.seriesLotsJson ?? ""); } catch { throw new Error("Для серии лотов укажите корректный JSON со списком квартир."); }
    if (!Array.isArray(parsed)) throw new Error("Список лотов должен быть JSON-массивом.");
    lots = parsed.map((entry, index) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry) || typeof entry.id !== "string" || !entry.id.trim()) {
        throw new Error("У каждого лота серии должен быть ID.");
      }
      const facts = Array.isArray(entry.facts) ? entry.facts : [];
      return {
        id: entry.id.trim(),
        facts: facts.filter((fact: unknown) => !!fact && typeof fact === "object" && !Array.isArray(fact))
          .map((fact: Record<string, unknown>) => ({
            key: text(fact.key, "fact" + index),
            value: typeof fact.value === "number" || typeof fact.value === "string" ? fact.value : "",
            scope: "LOT" as const,
            verified: fact.verified === true,
            ...(typeof fact.checkedAt === "string" ? { checkedAt: fact.checkedAt } : {}),
            ...(typeof fact.checkedBy === "string" ? { checkedBy: fact.checkedBy } : {}),
            ...(typeof fact.checkEvidenceReference === "string" ? { checkEvidenceReference: fact.checkEvidenceReference } : {}),
          })).filter((fact: NewBuildFact) => fact.value !== ""),
      };
    });
  } else {
    lots = [{ id: lotId, facts: lotFacts.map((fact) => ({ ...fact, scope: "LOT" as const })) }];
  }

  const media = Array.isArray(input.media) ? input.media.map(mediaItem) : [];
  const profile: NewBuildIntakeProfile = {
    marketType: "NEW_BUILD",
    listingScope,
    constructionStage,
    city: text(input.city),
    complexName: text(input.complexName),
    lots,
    complexFacts: parseFacts(input.complexFacts, "COMPLEX"),
    media,
  };
  const assessments = Array.isArray(input.assessments) ? input.assessments.map(photoAssessment) : [];
  const mediaTextReview = checkNewBuildMediaText(profile, assessments);
  return { profile, assessments, gallery: planNewBuildGallery(profile, assessments), mediaTextReview };
}
