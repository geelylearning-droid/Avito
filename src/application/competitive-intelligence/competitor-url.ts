import { createHash } from "node:crypto";

export type CompetitorListingUrl = {
  sourceUrl: string;
  canonicalUrl: string;
  canonicalUrlHash: string;
  externalItemId: string;
};

export type CompetitorSnapshotInput = CompetitorListingUrl & {
  observedAt: string;
  city: string | null;
  district: string | null;
  residentialComplex: string | null;
  propertyType: string | null;
  rooms: number | null;
  areaSqm: number | null;
  floor: number | null;
  floorsTotal: number | null;
  priceRub: number | null;
  title: string | null;
  description: string | null;
  photoCount: number | null;
  searchQuery: string | null;
  searchPosition: number | null;
  availabilityState: "AVAILABLE" | "UNAVAILABLE" | "UNKNOWN";
  captureQuality: "COMPLETE" | "PARTIAL";
  sourceKind: "manual_url";
  metricsObserved: false;
  impressions: null;
  views: null;
  contacts: null;
  favorites: null;
};

function cleanText(value: unknown, field: string, maxLength: number): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") throw new Error(field + ": ожидается текст");
  const result = value.trim();
  if (!result) return null;
  if (result.length > maxLength) throw new Error(field + ": превышена длина " + maxLength + " символов");
  return result;
}

function optionalNumber(value: unknown, field: string, options: { integer?: boolean; allowZero?: boolean } = {}): number | null {
  if (value === undefined || value === null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || (options.allowZero ? parsed < 0 : parsed <= 0) ||
      (options.integer && !Number.isInteger(parsed))) {
    throw new Error(field + ": некорректное числовое значение");
  }
  return parsed;
}

export function normalizeCompetitorUrl(rawUrl: unknown): CompetitorListingUrl {
  if (typeof rawUrl !== "string" || rawUrl.trim().length === 0 || rawUrl.length > 2048) {
    throw new Error("Укажите публичную ссылку на объявление Avito");
  }
  let parsed: URL;
  try { parsed = new URL(rawUrl.trim()); } catch { throw new Error("Некорректная ссылка"); }
  const allowedHosts = new Set(["avito.ru", "www.avito.ru", "m.avito.ru"]);
  if (parsed.protocol !== "https:" || !allowedHosts.has(parsed.hostname.toLowerCase()) ||
      parsed.username || parsed.password || parsed.port) {
    throw new Error("Разрешены только HTTPS-ссылки на публичные объявления avito.ru");
  }
  const pathname = parsed.pathname.replace(/\/{2,}/g, "/").replace(/\/$/, "");
  const idMatch = pathname.match(/(?:^|[_/])(\d{7,})(?:$|\/|\.html)/);
  if (!idMatch?.[1]) throw new Error("Не удалось определить ID объявления из адреса Avito");
  const externalItemId = idMatch[1];
  const canonicalUrl = "https://www.avito.ru" + (pathname || "/");
  const canonicalUrlHash = createHash("sha256").update(canonicalUrl, "utf8").digest("hex");
  return {
    sourceUrl: canonicalUrl,
    canonicalUrl,
    canonicalUrlHash,
    externalItemId,
  };
}

export function buildCompetitorSnapshot(raw: Record<string, unknown>, observedAt = new Date().toISOString()): CompetitorSnapshotInput {
  const url = normalizeCompetitorUrl(raw.url);
  if (!Number.isFinite(Date.parse(observedAt))) throw new Error("Некорректная дата наблюдения");
  const rooms = optionalNumber(raw.rooms, "Комнатность", { integer: true, allowZero: true });
  const floor = optionalNumber(raw.floor, "Этаж", { integer: true });
  const floorsTotal = optionalNumber(raw.floorsTotal, "Этажность", { integer: true });
  if (floor !== null && floorsTotal !== null && floor > floorsTotal) throw new Error("Этаж не может быть выше этажности дома");
  const priceRub = optionalNumber(raw.priceRub, "Цена", { integer: true, allowZero: true });
  const photoCount = optionalNumber(raw.photoCount, "Количество фотографий", { integer: true, allowZero: true });
  const searchPosition = optionalNumber(raw.searchPosition, "Позиция в поиске", { integer: true });
  const areaSqm = optionalNumber(raw.areaSqm, "Площадь");
  const title = cleanText(raw.title, "Заголовок", 200);
  const description = cleanText(raw.description, "Описание", 10000);
  const city = cleanText(raw.city, "Город", 120);
  const district = cleanText(raw.district, "Район", 120);
  const residentialComplex = cleanText(raw.residentialComplex, "Жилой комплекс", 160);
  const propertyType = cleanText(raw.propertyType, "Тип недвижимости", 60);
  const searchQuery = cleanText(raw.searchQuery, "Поисковый запрос", 300);
  const availability = raw.availabilityState;
  const availabilityState = availability === "AVAILABLE" || availability === "UNAVAILABLE" ? availability : "UNKNOWN";
  const filled = [city, district, propertyType, rooms, areaSqm, priceRub, title, description, photoCount].filter(x => x !== null).length;
  return {
    ...url,
    observedAt,
    city,
    district,
    residentialComplex,
    propertyType,
    rooms,
    areaSqm,
    floor,
    floorsTotal,
    priceRub,
    title,
    description,
    photoCount,
    searchQuery,
    searchPosition,
    availabilityState,
    captureQuality: filled >= 6 ? "COMPLETE" : "PARTIAL",
    sourceKind: "manual_url",
    metricsObserved: false,
    impressions: null,
    views: null,
    contacts: null,
    favorites: null,
  };
}
