export interface ListingMediaCandidate {
  id: string;
  position: number;
  kind: "PHOTO" | "FLOORPLAN" | "RENDER";
  width?: number;
  height?: number;
  qualityScore?: number;
  brightnessScore?: number;
  clutterScore?: number;
}

export interface CoverRecommendation {
  currentCoverId?: string;
  recommendedCoverId?: string;
  shouldChange: boolean;
  reason: string;
}

function score(media: ListingMediaCandidate): number {
  const kind = media.kind === "PHOTO" ? 0.25 : media.kind === "RENDER" ? 0.1 : 0;
  const quality = media.qualityScore ?? 0.5;
  const brightness = media.brightnessScore ?? 0.5;
  const clutter = media.clutterScore ?? 0.5;
  const landscape = media.width && media.height && media.width >= media.height ? 0.1 : 0;
  return quality * 0.45 + brightness * 0.2 + (1 - clutter) * 0.2 + kind + landscape;
}

export function recommendCover(media: readonly ListingMediaCandidate[]): CoverRecommendation {
  if (!media.length) return { shouldChange:false, reason:"Нет медиаматериалов для анализа обложки." };
  const current = [...media].sort((a,b) => a.position - b.position)[0];
  const ranked = [...media].sort((a,b) => score(b) - score(a));
  const best = ranked[0]!;
  const gain = score(best) - score(current!);
  if (best.id === current!.id || gain < 0.15) {
    return { currentCoverId:current!.id, recommendedCoverId:current!.id, shouldChange:false,
      reason:"Текущая обложка не уступает альтернативам достаточно сильно для отдельного теста." };
  }
  return { currentCoverId:current!.id, recommendedCoverId:best.id, shouldChange:true,
    reason:"Есть заметно более сильный кандидат для первого фото; проверить замену отдельным COVER-экспериментом." };
}
