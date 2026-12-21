export type NearbyPoiCategory =
  | "PARK" | "SQUARE" | "SCHOOL" | "KINDERGARTEN" | "HEALTHCARE"
  | "PHARMACY" | "GROCERY" | "SHOPPING" | "PUBLIC_TRANSPORT"
  | "SPORTS" | "CULTURE" | "OTHER";

export interface HeiGITConfig {
  apiKey: string;
  timeoutMs?: number;
  searchRadiusMeters?: number;
  maxDestinations?: number;
}

export interface HeiGITNearbyDestination {
  id: string;
  name: string;
  category: NearbyPoiCategory;
  latitude: number;
  longitude: number;
  walkingDistanceMeters?: number;
  walkingMinutes?: number;
  routeBasis: "PEDESTRIAN_ROUTE";
  provider: "HEIGIT_OPENROUTESERVICE";
  sourceUrl: string;
  observedAt: string;
  attribution: string;
}

export interface DiscoverNearbyDestinationsInput {
  complexName: string;
  city: string;
  countryCode?: string;
  /** When supplied, this address is geocoded instead of the project name. */
  address?: string;
}

interface Coordinate {
  longitude: number;
  latitude: number;
}

interface PoiCandidate extends Coordinate {
  id: string;
  name: string;
  category: NearbyPoiCategory;
  sourceUrl: string;
}

const API_BASE = "https://api.heigit.org";
const ATTRIBUTION = "© openrouteservice by HeiGIT | Data from OpenStreetMap";
const CATEGORY_IDS = [
  131, 132, 133, 134, 153, 156, 202, 203, 204, 206, 208,
  266, 268, 271, 272, 280, 282, 283, 288, 292, 299,
  426, 451, 456, 475, 492, 518, 587, 588, 604, 605, 610, 622,
] as const;
const CATEGORY_BY_ID: Readonly<Record<number, NearbyPoiCategory>> = {
  131: "CULTURE", 132: "CULTURE", 133: "CULTURE", 134: "CULTURE", 299: "CULTURE", 622: "CULTURE",
  153: "KINDERGARTEN", 156: "SCHOOL",
  202: "HEALTHCARE", 203: "HEALTHCARE", 204: "HEALTHCARE", 206: "HEALTHCARE",
  208: "PHARMACY",
  266: "SQUARE", 268: "PARK", 272: "PARK", 280: "PARK",
  271: "SPORTS", 282: "SPORTS", 283: "SPORTS", 288: "SPORTS", 292: "SPORTS",
  426: "GROCERY", 451: "GROCERY", 475: "GROCERY", 518: "GROCERY",
  456: "SHOPPING", 492: "SHOPPING",
  587: "PUBLIC_TRANSPORT", 588: "PUBLIC_TRANSPORT", 604: "PUBLIC_TRANSPORT",
  605: "PUBLIC_TRANSPORT", 610: "PUBLIC_TRANSPORT",
};

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined;
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizedText(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase("ru")
    .replace(/[ё]/g, "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function geocodeCoordinate(value: unknown, city: string, countryCode: string, expectedName: string): Coordinate {
  const root = record(value);
  const features = Array.isArray(root?.features) ? root.features : [];
  const expectedCity = normalizedText(city);
  const expected = normalizedText(expectedName);
  const candidates = features.flatMap((item) => {
    const feature = record(item);
    const properties = record(feature?.properties);
    const geometry = record(feature?.geometry);
    const coordinates = geometry?.coordinates;
    if (!Array.isArray(coordinates)) return [];
    const longitude = coordinates[0];
    const latitude = coordinates[1];
    if (!finite(longitude) || !finite(latitude)) return [];
    const resultCity = normalizedText(String(properties?.locality ?? properties?.localadmin ?? ""));
    const resultCountry = String(properties?.country_a ?? properties?.country_code ?? "").toUpperCase();
    const resultName = normalizedText(String(properties?.name ?? properties?.label ?? ""));
    const label = normalizedText(String(properties?.label ?? ""));
    const cityMatches = resultCity === expectedCity || label.includes(expectedCity);
    const countryMatches = !resultCountry || resultCountry === countryCode.toUpperCase();
    const nameMatches = resultName === expected || label.includes(expected);
    const rawConfidence = properties?.confidence;
    const confidence = finite(rawConfidence) ? rawConfidence : 0;
    return cityMatches && countryMatches && nameMatches && confidence >= 0.5
      ? [{ longitude, latitude, confidence }]
      : [];
  }).sort((a, b) => b.confidence - a.confidence);
  if (!candidates.length) {
    throw new Error("HeiGIT geocoding did not return a confident project-name match in the requested city and country.");
  }
  if (candidates.length > 1 && candidates[0]!.confidence === candidates[1]!.confidence &&
      (candidates[0]!.longitude !== candidates[1]!.longitude || candidates[0]!.latitude !== candidates[1]!.latitude)) {
    throw new Error("HeiGIT geocoding returned ambiguous project locations.");
  }
  return { longitude: candidates[0]!.longitude, latitude: candidates[0]!.latitude };
}

function categoryFromProperties(properties: Record<string, unknown>): NearbyPoiCategory | undefined {
  const ids = record(properties.category_ids);
  if (!ids) return undefined;
  const matched = Object.keys(ids).map(Number).find((id) => CATEGORY_BY_ID[id] !== undefined);
  return matched === undefined ? undefined : CATEGORY_BY_ID[matched];
}

function parsePoiFeatures(value: unknown, maxDestinations: number): PoiCandidate[] {
  const root = record(value);
  const features = Array.isArray(root?.features) ? root.features : undefined;
  if (!features) throw new Error("HeiGIT POI response has an unexpected shape.");
  const results: PoiCandidate[] = [];
  const seen = new Set<string>();
  for (const item of features) {
    const feature = record(item);
    const properties = record(feature?.properties);
    const geometry = record(feature?.geometry);
    const coordinates = geometry?.coordinates;
    if (!properties || !Array.isArray(coordinates)) continue;
    const longitude = coordinates[0];
    const latitude = coordinates[1];
    if (!finite(longitude) || !finite(latitude)) continue;
    const category = categoryFromProperties(properties);
    if (!category) continue;
    const tags = record(properties.osm_tags);
    const name = String(properties.name ?? tags?.name ?? "").trim();
    const rawOsmType = properties.osm_type;
    const osmType = rawOsmType === 1 ? "node" : rawOsmType === 2 ? "way" : rawOsmType === 3 ? "relation"
      : typeof rawOsmType === "string" && ["node", "way", "relation"].includes(rawOsmType.toLowerCase())
        ? rawOsmType.toLowerCase() : undefined;
    const osmId = properties.osm_id;
    if (!name || !osmType ||
        !(typeof osmId === "number" || (typeof osmId === "string" && /^\d+$/.test(osmId)))) continue;
    const id = `${osmType}:${osmId}`;
    if (seen.has(id)) continue;
    seen.add(id);
    results.push({
      id, name, category, longitude, latitude,
      sourceUrl: `https://www.openstreetmap.org/${osmType}/${osmId}`,
    });
    if (results.length >= maxDestinations) break;
  }
  return results;
}

function matrixValues(value: unknown, key: "distances" | "durations", count: number): Array<number | null> {
  const root = record(value);
  const matrix = root?.[key];
  if (!Array.isArray(matrix) || !Array.isArray(matrix[0]) || matrix[0].length !== count) {
    throw new Error(`HeiGIT matrix response has an invalid ${key} matrix.`);
  }
  return (matrix[0] as unknown[]).map((item) => finite(item) && item > 0 ? item : null);
}

export class HeiGITGeospatialClient {
  private readonly timeoutMs: number;
  private readonly searchRadiusMeters: number;
  private readonly maxDestinations: number;

  constructor(
    private readonly config: HeiGITConfig,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly now: () => Date = () => new Date(),
  ) {
    if (!config.apiKey.trim()) throw new Error("HEIGIT_API_KEY is required.");
    this.timeoutMs = config.timeoutMs ?? 12_000;
    this.searchRadiusMeters = config.searchRadiusMeters ?? 1_500;
    this.maxDestinations = config.maxDestinations ?? 20;
    if (!Number.isSafeInteger(this.timeoutMs) || this.timeoutMs < 1_000 || this.timeoutMs > 60_000) {
      throw new Error("HeiGIT timeout must be between 1000 and 60000 ms.");
    }
    if (!Number.isSafeInteger(this.searchRadiusMeters) || this.searchRadiusMeters < 100 || this.searchRadiusMeters > 5_000) {
      throw new Error("HeiGIT search radius must be between 100 and 5000 meters.");
    }
    if (!Number.isSafeInteger(this.maxDestinations) || this.maxDestinations < 1 || this.maxDestinations > 30) {
      throw new Error("HeiGIT destination limit must be between 1 and 30.");
    }
  }

  private buildHeaders(input: HeadersInit | undefined): Headers {
    const headers = new Headers(input);
    headers.set("authorization", this.config.apiKey);
    if (!headers.has("accept")) headers.set("accept", "application/json");
    return headers;
  }

  private async request(path: string, init: RequestInit): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${API_BASE}${path}`, {
        ...init,
        headers: this.buildHeaders(init.headers),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new Error("HeiGIT request failed due to a network or timeout error.");
    }
    if (!response.ok) {
      throw new Error(`HeiGIT request failed with HTTP ${response.status}.`);
    }
    try {
      return await response.json() as unknown;
    } catch {
      throw new Error("HeiGIT returned invalid JSON.");
    }
  }

  async discoverNearbyDestinations(input: DiscoverNearbyDestinationsInput): Promise<HeiGITNearbyDestination[]> {
    const complexName = input.complexName.trim();
    const city = input.city.trim();
    const countryCode = (input.countryCode ?? "RU").trim().toUpperCase();
    if (!complexName || !city || !/^[A-Z]{2}$/.test(countryCode)) {
      throw new Error("A complex name, city and two-letter country code are required.");
    }
    const query = input.address?.trim() || complexName;
    const geocodeUrl = new URL(`${API_BASE}/pelias/v1/search`);
    geocodeUrl.searchParams.set("text", `${query}, ${city}`);
    geocodeUrl.searchParams.set("boundary.country", countryCode);
    geocodeUrl.searchParams.set("size", "5");
    const geocoded = await this.request(`${geocodeUrl.pathname}${geocodeUrl.search}`, { method: "GET" });
    const origin = geocodeCoordinate(geocoded, city, countryCode, query);

    const poiResponse = await this.request("/openpoiservice/v0/pois", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        request: "pois",
        geometry: {
          geojson: { type: "Point", coordinates: [origin.longitude, origin.latitude] },
          buffer: this.searchRadiusMeters,
        },
        filters: { category_ids: CATEGORY_IDS },
        limit: 100,
        sortby: "distance",
      }),
    });
    const candidates = parsePoiFeatures(poiResponse, this.maxDestinations);
    if (!candidates.length) return [];

    const locations = [
      [origin.longitude, origin.latitude],
      ...candidates.map((item) => [item.longitude, item.latitude]),
    ];
    const matrix = await this.request("/openrouteservice/v2/matrix/foot-walking", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        locations,
        sources: [0],
        destinations: candidates.map((_, index) => index + 1),
        metrics: ["distance", "duration"],
        units: "m",
      }),
    });
    const distances = matrixValues(matrix, "distances", candidates.length);
    const durations = matrixValues(matrix, "durations", candidates.length);
    const observedAt = this.now().toISOString();
    return candidates.flatMap((candidate, index) => {
      const distance = distances[index] ?? null;
      const duration = durations[index] ?? null;
      if (distance === null && duration === null) return [];
      return [{
        ...candidate,
        ...(distance !== null ? { walkingDistanceMeters: Math.round(distance) } : {}),
        ...(duration !== null ? { walkingMinutes: Math.max(1, Math.ceil(duration / 60)) } : {}),
        routeBasis: "PEDESTRIAN_ROUTE" as const,
        provider: "HEIGIT_OPENROUTESERVICE" as const,
        observedAt,
        attribution: ATTRIBUTION,
      }];
    });
  }
}
