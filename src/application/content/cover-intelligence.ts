export interface ListingMediaCandidate {
  id: string;
  position: number;
  kind: "PHOTO" | "FLOORPLAN" | "RENDER";
  width?: number;
  height?: number;
  qualityScore?: number;
  brightnessScore?: number;
  clutterScore?: number;
  scene?: "INTERIOR" | "EXTERIOR" | "FLOORPLAN" | "OTHER";
  hasTextOverlay?: boolean;
  hasWatermark?: boolean;
  attractivenessScore?: number;
  informationScore?: number;
  visualFeedback?: string;
  isCover?: boolean;
}

export interface CoverRecommendation {
  currentCoverId?: string;
  recommendedCoverId?: string;
  shouldChange: boolean;
  reason: string;
  improvementAdvice?: string;
}

function score(media: ListingMediaCandidate): number {
  const kind = media.kind === "PHOTO" ? 0.25 : media.kind === "RENDER" ? 0.1 : 0;
  const quality = media.qualityScore ?? 0.5;
  const brightness = media.brightnessScore ?? 0.5;
  const clutter = media.clutterScore ?? 0.5;
  const landscape = media.width && media.height && media.width >= media.height ? 0.1 : 0;
  const attractive = media.attractivenessScore ?? 0.5;
  const informative = media.informationScore ?? 0.5;
  const scene = media.scene === "INTERIOR" ? 0.12 : media.scene === "EXTERIOR" ? 0.05 : 0;
  const overlayPenalty = media.hasTextOverlay ? 0.12 : 0;
  const watermarkPenalty = media.hasWatermark ? 0.18 : 0;
  return quality * 0.3 + brightness * 0.1 + (1 - clutter) * 0.12 + attractive * 0.18 + informative * 0.12 + kind + landscape + scene - overlayPenalty - watermarkPenalty;
}

export function recommendCover(media: readonly ListingMediaCandidate[]): CoverRecommendation {
  if (!media.length) return { shouldChange:false, reason:"Нет медиаматериалов для анализа обложки.", improvementAdvice:"Добавьте качественные фотографии объекта; первым кадром используйте самый информативный реальный снимок." };
  const current = media.find(item => item.isCover) ?? [...media].sort((a,b) => a.position - b.position)[0];
  const ranked = [...media].sort((a,b) => score(b) - score(a));
  const best = ranked[0]!;
  const gain = score(best) - score(current!);
  if (best.id === current!.id || gain < 0.15) {
    return { currentCoverId:current!.id, recommendedCoverId:current!.id, shouldChange:false,
      reason:"Текущая обложка не уступает альтернативам достаточно сильно для отдельного теста.",
      improvementAdvice:current!.visualFeedback ?? "Существенно лучшей альтернативы нет. Проверьте, что первый кадр светлый, резкий, без лишнего текста и показывает главное преимущество объекта." };
  }
  return { currentCoverId:current!.id, recommendedCoverId:best.id, shouldChange:true,
    reason:"Есть заметно более сильный кандидат для первого фото; проверить замену отдельным COVER-экспериментом.",
    improvementAdvice:best.visualFeedback ?? "Используйте выбранный кадр и проверьте изменение отдельно, не меняя одновременно заголовок или цену." };
}
