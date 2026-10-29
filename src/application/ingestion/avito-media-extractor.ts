import { createHash } from "node:crypto";

export interface ObservedListingMedia {
  id: string;
  position: number;
  kind: "PHOTO" | "FLOORPLAN" | "RENDER";
  sourceUrl: string;
  width?: number;
  height?: number;
}

function urls(raw: Readonly<Record<string, unknown>>): string[] {
  const value = raw.images ?? raw.photos;
  if (!Array.isArray(value)) return [];
  return value.map((x) => typeof x === "string" ? x : (
    x && typeof x === "object" && typeof (x as Record<string,unknown>).url === "string"
      ? String((x as Record<string,unknown>).url) : ""
  )).filter(Boolean);
}

export function extractInventoryMedia(externalItemId: string, raw: Readonly<Record<string, unknown>>): ObservedListingMedia[] {
  return urls(raw).map((sourceUrl, position) => ({
    id:createHash("sha256").update(externalItemId + ":" + sourceUrl).digest("hex").slice(0,32),
    position, kind:"PHOTO" as const, sourceUrl,
  }));
}
