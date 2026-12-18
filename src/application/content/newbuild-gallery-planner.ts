import type { PhotoAssessment } from "../media/photo-intelligence.js";
import { validateNewBuildIntake, type NewBuildIntakeProfile, type NewBuildMediaItem } from "./newbuild-intake.js";

export interface NewBuildCoverCandidate {
  mediaId: string;
  concept: "UNIT_PLAN" | "BUILDING_OR_COURTYARD" | "ROOM_OR_SHOWROOM";
  rationale: string;
}

export interface NewBuildGalleryPlan {
  status: "READY" | "NEEDS_HUMAN_REVIEW" | "BLOCKED";
  orderedMediaIds: string[];
  coverCandidates: NewBuildCoverCandidate[];
  requestedMedia: ReturnType<typeof validateNewBuildIntake>["requestedMedia"];
  seriesMatrix: Array<{ lotId: string; verifiedFactKeys: string[]; mediaIds: string[] }>;
  reviewIssues: string[];
}

function stagePriority(item: NewBuildMediaItem, stage: NewBuildIntakeProfile["constructionStage"], scope: NewBuildIntakeProfile["listingScope"]): number {
  const order = scope === "COMPLEX_CARD"
    ? ["MASTER_PLAN", "TYPICAL_PLAN", "REAL_FACADE", "REAL_COURTYARD", "REAL_LOBBY", "LOCATION", "CONSTRUCTION_PROGRESS", "VISUALIZATION", "VIDEO"]
    : stage === "COMMISSIONED"
      ? ["REAL_INTERIOR", "REAL_FACADE", "REAL_LOBBY", "REAL_COURTYARD", "UNIT_PLAN", "REAL_VIEW", "SHOWROOM", "LOCATION", "VIDEO"]
      : ["UNIT_PLAN", "TYPICAL_PLAN", "INFOGRAPHIC", "VISUALIZATION", "REAL_VIEW", "REAL_FACADE", "REAL_LOBBY", "REAL_COURTYARD", "CONSTRUCTION_PROGRESS", "LOCATION", "VIDEO"];
  const index = order.indexOf(item.kind);
  return index < 0 ? order.length : index;
}

function coverConcept(item: NewBuildMediaItem): NewBuildCoverCandidate["concept"] | undefined {
  if (item.kind === "UNIT_PLAN") return "UNIT_PLAN";
  if (item.kind === "REAL_FACADE" || item.kind === "REAL_COURTYARD") return "BUILDING_OR_COURTYARD";
  if (item.kind === "REAL_INTERIOR" || item.kind === "SHOWROOM" || item.kind === "VISUALIZATION") return "ROOM_OR_SHOWROOM";
  return undefined;
}

export function planNewBuildGallery(
  profile: NewBuildIntakeProfile,
  assessments: readonly PhotoAssessment[],
): NewBuildGalleryPlan {
  const intake = validateNewBuildIntake(profile);
  const assessmentById = new Map(assessments.map((assessment) => [assessment.photoId, assessment]));
  const eligible = profile.media.filter((item) => {
    const assessment = assessmentById.get(item.id);
    return intake.eligibleMediaIds.includes(item.id) && !!assessment &&
      !assessment.duplicateOf && !assessment.issues.includes("misleading_visual_change");
  });

  const ordered = [...eligible].sort((a, b) => {
    const priority = stagePriority(a, profile.constructionStage, profile.listingScope) -
      stagePriority(b, profile.constructionStage, profile.listingScope);
    if (priority !== 0) return priority;
    return (assessmentById.get(b.id)?.informationScore ?? 0) -
      (assessmentById.get(a.id)?.informationScore ?? 0);
  });

  const concepts = new Set<NewBuildCoverCandidate["concept"]>();
  const coverCandidates: NewBuildCoverCandidate[] = [];
  const coverEligible = [...eligible].sort((a, b) => {
    const priority = stagePriority(a, profile.constructionStage, profile.listingScope) -
      stagePriority(b, profile.constructionStage, profile.listingScope);
    if (priority !== 0) return priority;
    return (assessmentById.get(b.id)?.coverScore ?? 0) -
      (assessmentById.get(a.id)?.coverScore ?? 0);
  });
  for (const item of coverEligible) {
    const concept = coverConcept(item);
    if (!concept || concepts.has(concept)) continue;
    concepts.add(concept);
    coverCandidates.push({
      mediaId: item.id,
      concept,
      rationale: "Предложение основано на доступном материале и его оценке; результат требует выбора оператором.",
    });
    if (coverCandidates.length === 3) break;
  }

  const seriesMatrix = profile.listingScope === "MULTI_LOT_SERIES"
    ? profile.lots.map((lot) => ({
        lotId: lot.id,
        verifiedFactKeys: lot.facts.filter((fact) => fact.verified && fact.scope === "LOT").map((fact) => fact.key),
        mediaIds: ordered.filter((item) => item.subjectScope === "LOT" && item.lotId === lot.id).map((item) => item.id),
      }))
    : [];

  const reviewIssues = intake.issues.map((issue) => issue.code);
  for (const assessment of assessments) {
    if (assessment.issues.includes("watermark_detected")) reviewIssues.push("media_watermark_requires_review:" + assessment.photoId);
    if (assessment.issues.includes("text_overlay_detected")) reviewIssues.push("media_text_overlay_requires_review:" + assessment.photoId);
    if (assessment.issues.includes("media_kind_scene_mismatch")) reviewIssues.push("media_kind_scene_mismatch:" + assessment.photoId);
  }
  if (eligible.length !== profile.media.length) reviewIssues.push("some_media_not_eligible_or_not_assessed");
  if (coverCandidates.length === 0) reviewIssues.push("no_evidence_supported_cover_candidate");

  return {
    status: intake.status === "BLOCKED" ? "BLOCKED" :
      intake.status === "NEEDS_HUMAN_REVIEW" || reviewIssues.length > 0 ? "NEEDS_HUMAN_REVIEW" : "READY",
    orderedMediaIds: ordered.map((item) => item.id),
    coverCandidates,
    requestedMedia: intake.requestedMedia,
    seriesMatrix,
    reviewIssues: [...new Set(reviewIssues)],
  };
}
