import type { PhotoAssessment } from "../media/photo-intelligence.js";
import type { NewBuildFact, NewBuildIntakeProfile } from "./newbuild-intake.js";

export type NewBuildMediaTextStatus =
  | "NO_TEXT_DETECTED"
  | "NOT_ANALYZED"
  | "TEXT_REQUIRES_REVIEW"
  | "NUMERIC_TEXT_MATCHED"
  | "UNMATCHED_NUMERIC_TEXT"
  | "PROMOTIONAL_OVERLAY_REVIEW";

export interface NewBuildMediaTextCheck {
  mediaId: string;
  visibleText: string[];
  numericTokens: string[];
  unmatchedNumericTokens: string[];
  matchedFactKeys: string[];
  status: NewBuildMediaTextStatus;
  explanation: string;
  limitation: string;
  humanReviewRequired: true;
}

const LIMITATION = "Извлечение текста моделью носит справочный характер и не является гарантированным OCR. Сверьте каждую надпись непосредственно на изображении и с первичным источником.";

function normalizeNumber(value: string): string {
  return value.replace(/\s+/g, "").replace(",", ".").replace(/\.0+$/, "");
}

function numericTokens(value: string): string[] {
  return [...value.matchAll(/\d[\d\s]*(?:[.,]\d+)?/g)]
    .map((match) => normalizeNumber(match[0].trim()))
    .filter(Boolean);
}

function factsForMedia(profile: NewBuildIntakeProfile, mediaScope: string, lotId?: string, buildingId?: string): NewBuildFact[] {
  const buildingFacts = (profile.buildingFacts ?? [])
    .filter((building) => buildingId ? building.buildingId === buildingId : false)
    .flatMap((building) => building.facts);
  if (mediaScope === "LOT" && lotId) {
    const lot = profile.lots.find((item) => item.id === lotId);
    const matchingBuildingFacts = (profile.buildingFacts ?? [])
      .filter((building) => building.buildingId === lot?.buildingId)
      .flatMap((building) => building.facts);
    return [
      ...(lot?.facts ?? []),
      ...matchingBuildingFacts,
      ...profile.complexFacts,
    ].filter((fact) => fact.verified);
  }
  if (mediaScope === "BUILDING") {
    return [...buildingFacts, ...profile.complexFacts].filter((fact) => fact.verified);
  }
  return profile.complexFacts.filter((fact) => fact.verified);
}

export function checkNewBuildMediaText(
  profile: NewBuildIntakeProfile,
  assessments: readonly PhotoAssessment[],
): NewBuildMediaTextCheck[] {
  const mediaById = new Map(profile.media.map((media) => [media.id, media]));
  return assessments.map((assessment) => {
    const media = mediaById.get(assessment.photoId);
    const visibleText = assessment.visibleText ?? [];
    const tokens = visibleText.flatMap(numericTokens);
    const trustedFacts = media ? factsForMedia(profile, media.subjectScope, media.lotId, media.buildingId) : [];
    const knownNumbers = new Set(trustedFacts.flatMap((fact) => numericTokens(String(fact.value))));
    const unmatched = tokens.filter((token) => !knownNumbers.has(token));
    const matchedFactKeys = trustedFacts.filter((fact) => {
      const factNumbers = numericTokens(String(fact.value));
      return factNumbers.length > 0 && factNumbers.some((token) => tokens.includes(token));
    }).map((fact) => fact.key);
    const overlayDetected = assessment.issues.includes("text_overlay_detected");
    const status: NewBuildMediaTextStatus = overlayDetected
      ? "PROMOTIONAL_OVERLAY_REVIEW"
      : assessment.visibleText === undefined
        ? "NOT_ANALYZED"
        : visibleText.length === 0
          ? "NO_TEXT_DETECTED"
          : unmatched.length > 0
            ? "UNMATCHED_NUMERIC_TEXT"
            : tokens.length > 0
              ? "NUMERIC_TEXT_MATCHED"
              : "TEXT_REQUIRES_REVIEW";
    const explanation = status === "PROMOTIONAL_OVERLAY_REVIEW"
      ? "Модель отметила текстовый оверлей. Проверьте каждую надпись и её основание."
      : status === "UNMATCHED_NUMERIC_TEXT"
        ? "В изображении найдены числа, которые не сопоставились с подтверждёнными фактами в соответствующей области объекта."
        : status === "NUMERIC_TEXT_MATCHED"
          ? "Числа из изображения найдены среди значений подтверждённых фактов; это не подтверждает корректность самой надписи."
          : status === "TEXT_REQUIRES_REVIEW"
            ? "Найдены текстовые фрагменты без чисел. Проверьте, являются ли они подписями плана или рекламными утверждениями."
            : status === "NO_TEXT_DETECTED"
              ? "Модель не обнаружила читаемых текстовых фрагментов; это не гарантирует отсутствия мелких надписей."
              : "Текстовое извлечение недоступно для этого материала.";
    return {
      mediaId: assessment.photoId,
      visibleText,
      numericTokens: tokens,
      unmatchedNumericTokens: unmatched,
      matchedFactKeys: [...new Set(matchedFactKeys)],
      status,
      explanation,
      limitation: LIMITATION,
      humanReviewRequired: true,
    };
  });
}
