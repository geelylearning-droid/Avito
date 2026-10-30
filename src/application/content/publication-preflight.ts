import type { ContentVersion, Listing, Property } from "../../domain/model.js";
import type { ListingMediaCandidate } from "../content/cover-intelligence.js";

export type PublicationBlocker =
  | "property_unavailable"
  | "price_missing"
  | "content_missing"
  | "content_not_compliant"
  | "title_missing"
  | "description_missing"
  | "media_missing"
  | "media_invalid";

export interface PublicationPreflight {
  ready: boolean;
  blockers: PublicationBlocker[];
  warnings: string[];
}

function validMedia(media: ListingMediaCandidate): boolean {
  if (!media.id.trim()) return false;
  if (media.position < 0 || !Number.isInteger(media.position)) return false;
  if (media.width !== undefined && (!Number.isInteger(media.width) || media.width <= 0)) return false;
  if (media.height !== undefined && (!Number.isInteger(media.height) || media.height <= 0)) return false;
  return true;
}

export function preflightPublication(input: {
  listing: Listing;
  property: Property;
  content?: ContentVersion;
  media: readonly ListingMediaCandidate[];
}): PublicationPreflight {
  const blockers: PublicationBlocker[] = [];
  const warnings: string[] = [];

  if (input.property.status !== "AVAILABLE" || input.property.available === false) {
    blockers.push("property_unavailable");
  }
  if (input.property.priceKopecks === undefined || !Number.isSafeInteger(input.property.priceKopecks) || input.property.priceKopecks <= 0) {
    blockers.push("price_missing");
  }
  if (!input.content) {
    blockers.push("content_missing");
  } else {
    if (input.content.complianceStatus !== "PASSED") blockers.push("content_not_compliant");
    if (!input.content.title.trim()) blockers.push("title_missing");
    if (!input.content.description.trim()) blockers.push("description_missing");
  }
  if (input.media.length === 0) {
    blockers.push("media_missing");
  } else if (input.media.some((media) => !validMedia(media))) {
    blockers.push("media_invalid");
  }

  if (input.listing.externalItemId) {
    warnings.push("У объявления уже есть внешний ID; для повторной публикации нужен отдельный режим обновления.");
  }
  if (input.media.some((media) => media.hasWatermark)) {
    warnings.push("В медиаматериалах обнаружен водяной знак; проверьте его влияние на качество карточки.");
  }
  if (input.media.some((media) => media.hasTextOverlay)) {
    warnings.push("В медиаматериалах обнаружен текстовый оверлей; проверьте первый кадр отдельно.");
  }

  return { ready: blockers.length === 0, blockers, warnings };
}
