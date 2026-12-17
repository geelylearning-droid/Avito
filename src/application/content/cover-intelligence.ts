export interface ListingMediaCandidate {
  id: string;
  position: number;
  kind: "PHOTO" | "FLOORPLAN" | "RENDER";
  width?: number;
  height?: number;
  technicalStatus?: "PASS" | "REVIEW" | "BLOCK";
  modelConfidence?: number;
  qualityScore?: number;
  brightnessScore?: number;
  clutterScore?: number;
  scene?: "INTERIOR" | "EXTERIOR" | "FLOORPLAN" | "OTHER";
  hasTextOverlay?: boolean;
  hasWatermark?: boolean;
  attractivenessScore?: number;
  informationScore?: number;
  visualFeedback?: string;
}

export type CoverRecommendationStatus = "RECOMMEND" | "NO_CHANGE" | "INSUFFICIENT_DATA";

export interface CoverRecommendation {
  status: CoverRecommendationStatus;
  currentCoverId?: string;
  recommendedCoverId?: string;
  shouldChange: boolean;
  confidence?: number;
  reason: string;
  improvementAdvice?: string;
}

const MIN_PIXELS = 1_000_000;
const MIN_MODEL_CONFIDENCE = 0.7;
const MIN_SCORE_GAIN = 0.15;

function isUnitScore(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}

function isEligible(media: ListingMediaCandidate): boolean {
  if (media.kind !== "PHOTO" || media.technicalStatus !== "PASS") return false;
  if (!Number.isSafeInteger(media.width) || !Number.isSafeInteger(media.height)) return false;
  const pixelCount = (media.width ?? 0) * (media.height ?? 0);
  if ((media.width ?? 0) <= 0 || (media.height ?? 0) <= 0 || !Number.isSafeInteger(pixelCount) || pixelCount < MIN_PIXELS) return false;
  if (!isUnitScore(media.modelConfidence) || media.modelConfidence < MIN_MODEL_CONFIDENCE) return false;
  if (!isUnitScore(media.qualityScore) || !isUnitScore(media.brightnessScore)
    || !isUnitScore(media.clutterScore) || !isUnitScore(media.attractivenessScore)
    || !isUnitScore(media.informationScore)) return false;
  if (media.scene !== "INTERIOR" && media.scene !== "EXTERIOR") return false;
  if (media.hasTextOverlay === undefined || media.hasWatermark === undefined) return false;
  return true;
}

function score(media: ListingMediaCandidate): number {
  // Scores are used only after all required evidence has been validated.
  const quality = media.qualityScore!;
  const brightness = media.brightnessScore!;
  const clutter = media.clutterScore!;
  const attractive = media.attractivenessScore!;
  const informative = media.informationScore!;
  const landscape = media.width! >= media.height! ? 0.05 : 0;
  const scene = media.scene === "INTERIOR" ? 0.05 : 0.02;
  const overlayPenalty = media.hasTextOverlay ? 0.12 : 0;
  const watermarkPenalty = media.hasWatermark ? 0.18 : 0;
  return quality * 0.3 + brightness * 0.1 + (1 - clutter) * 0.12
    + attractive * 0.18 + informative * 0.12 + landscape + scene
    - overlayPenalty - watermarkPenalty;
}

export function recommendCover(media: readonly ListingMediaCandidate[]): CoverRecommendation {
  if (!media.length) {
    return { status:"INSUFFICIENT_DATA", shouldChange:false,
      reason:"Нет фотографий для анализа обложки.",
      improvementAdvice:"Добавьте реальные фотографии объекта. Рекомендация появится после технической и визуальной оценки." };
  }

  const ordered = [...media].sort((a,b) => a.position - b.position);
  const current = ordered[0]!;
  if (new Set(media.map((item) => item.id)).size !== media.length) {
    return { status:"INSUFFICIENT_DATA", currentCoverId:current.id, shouldChange:false,
      reason:"В наборе обнаружены повторяющиеся идентификаторы фотографий; сравнение остановлено." };
  }

  if (!isEligible(current)) {
    return { status:"INSUFFICIENT_DATA", currentCoverId:current.id, shouldChange:false,
      reason:"Текущая обложка или её оценка не прошла требования полноты данных. Нельзя надёжно сравнить альтернативы.",
      improvementAdvice:"Проверьте исходный файл и завершите техническую и визуальную оценку текущей обложки." };
  }

  const alternatives = ordered.filter((item) => item.id !== current.id && isEligible(item));
  if (!alternatives.length) {
    return { status:"INSUFFICIENT_DATA", currentCoverId:current.id, shouldChange:false,
      reason:"Нет альтернативной фотографии с достаточными техническими и визуальными данными для сравнения." };
  }

  const currentScore = score(current);
  const ranked = alternatives.sort((a,b) => score(b) - score(a));
  const best = ranked[0]!;
  const gain = score(best) - currentScore;
  if (gain < MIN_SCORE_GAIN) {
    return { status:"NO_CHANGE", currentCoverId:current.id, recommendedCoverId:current.id,
      shouldChange:false, confidence:Math.min(current.modelConfidence!, best.modelConfidence!),
      reason:"Оценённые альтернативы не превосходят текущую обложку на установленную величину. Данных за замену недостаточно.",
      improvementAdvice:current.visualFeedback ?? "Сохраните текущую обложку; не меняйте её без результатов отдельного эксперимента." };
  }

  return { status:"RECOMMEND", currentCoverId:current.id, recommendedCoverId:best.id,
    shouldChange:true, confidence:Math.min(current.modelConfidence!, best.modelConfidence!),
    reason:"Есть альтернативный реальный снимок с достаточными техническими и визуальными данными и заметно более высокой модельной оценкой. Это гипотеза для эксперимента, а не доказанный рост CTR.",
    improvementAdvice:best.visualFeedback ?? "Проверьте альтернативную обложку отдельным экспериментом, не меняя одновременно другие элементы объявления." };
}
