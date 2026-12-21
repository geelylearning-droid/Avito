import {
  type PropertyPassportDraft,
  type PassportEvidence,
  type PassportFactObservation,
  type PassportSource,
} from "../../domain/property-passport.js";

export interface NearbyDestinationObservation {
  id: string;
  name: string;
  category: "PARK" | "SQUARE" | "SCHOOL" | "KINDERGARTEN" | "HEALTHCARE" | "PHARMACY" | "GROCERY" | "SHOPPING" | "PUBLIC_TRANSPORT" | "SPORTS" | "CULTURE" | "OTHER";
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

export interface MergeNearbyDestinationsInput {
  passport: PropertyPassportDraft;
  destinations: readonly NearbyDestinationObservation[];
  createId: (kind: "fact" | "evidence") => string;
}

export interface MergeNearbyDestinationsResult {
  passport: PropertyPassportDraft;
  addedFactIds: readonly string[];
  addedDestinationIds: readonly string[];
}

const SOURCE_ID = "source-heigit-geospatial";
const SOURCE: Omit<PassportSource, "registeredAt"> = {
  id: SOURCE_ID,
  kind: "MAP_PROVIDER",
  authority: "MAP_PROVIDER",
  evidenceClass: "B",
  title: "HeiGIT OpenPOIService / OpenRouteService · OpenStreetMap",
  url: "https://api.heigit.org/",
  accessStatus: "ALLOWED",
};

const CATEGORY_VALUES = new Set<NearbyDestinationObservation["category"]>([
  "PARK", "SQUARE", "SCHOOL", "KINDERGARTEN", "HEALTHCARE", "PHARMACY",
  "GROCERY", "SHOPPING", "PUBLIC_TRANSPORT", "SPORTS", "CULTURE", "OTHER",
]);

function factPrefix(id: string): string {
  const match = /^(node|way|relation):(\d+)$/.exec(id);
  if (!match) throw new Error("HeiGIT returned an invalid OpenStreetMap element identity.");
  return `location.poi.${match[1]}_${match[2]}`;
}

function validMetric(value: number | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function validateDestination(destination: NearbyDestinationObservation): void {
  const prefix = factPrefix(destination.id);
  if (!destination.name.trim() || destination.name.trim().length > 160 ||
      !CATEGORY_VALUES.has(destination.category) ||
      !Number.isFinite(destination.latitude) || destination.latitude < -90 || destination.latitude > 90 ||
      !Number.isFinite(destination.longitude) || destination.longitude < -180 || destination.longitude > 180 ||
      !Number.isFinite(Date.parse(destination.observedAt)) ||
      destination.routeBasis !== "PEDESTRIAN_ROUTE" ||
      destination.provider !== "HEIGIT_OPENROUTESERVICE" ||
      destination.sourceUrl !== `https://www.openstreetmap.org/${destination.id.replace(":", "/")}` ||
      !destination.attribution.trim() ||
      (!validMetric(destination.walkingDistanceMeters) && !validMetric(destination.walkingMinutes))) {
    throw new Error(`HeiGIT destination is incomplete or invalid: ${prefix}`);
  }
}

function createUniqueId(
  kind: "fact" | "evidence",
  createId: MergeNearbyDestinationsInput["createId"],
  used: Set<string>,
): string {
  const id = createId(kind).trim();
  if (!id || used.has(id)) throw new Error(`HeiGIT mapping generated an empty or duplicate ${kind} ID.`);
  used.add(id);
  return id;
}

/**
 * Adds map-provider observations to the canonical passport snapshot.
 * Provider-backed location and route fields are system-verified under the
 * MAP_PROVIDER policy and 30-day freshness rule. They are kept out of the
 * listing-fact adapter; the marketing profile consumes them as sourced context.
 */
export function mergeNearbyDestinationsIntoPassport(
  input: MergeNearbyDestinationsInput,
): MergeNearbyDestinationsResult {
  if (!input.destinations.length) {
    return { passport: input.passport, addedFactIds: [], addedDestinationIds: [] };
  }
  const existingSource = input.passport.sources.find((source) => source.id === SOURCE_ID);
  if (existingSource && (
    existingSource.kind !== SOURCE.kind ||
    existingSource.authority !== SOURCE.authority ||
    existingSource.evidenceClass !== SOURCE.evidenceClass ||
    existingSource.accessStatus !== "ALLOWED"
  )) {
    throw new Error("The reserved HeiGIT source ID is already registered with incompatible authority.");
  }

  const uniqueDestinations = new Map<string, NearbyDestinationObservation>();
  for (const destination of input.destinations) {
    validateDestination(destination);
    const previous = uniqueDestinations.get(destination.id);
    if (!previous || Date.parse(destination.observedAt) >= Date.parse(previous.observedAt)) {
      uniqueDestinations.set(destination.id, destination);
    }
  }

  const usedIds = new Set([
    ...input.passport.facts.map((fact) => fact.id),
    ...input.passport.evidence.map((evidence) => evidence.id),
  ]);
  const source: PassportSource = existingSource ?? {
    ...SOURCE,
    registeredAt: [...uniqueDestinations.values()].map((item) => item.observedAt).sort()[0]!,
  };
  const existingFacts = input.passport.facts.map((fact): PassportFactObservation => {
    const prefix = fact.factKey.match(/^(location\.poi\.(?:node|way|relation)_\d+)\./)?.[1];
    if (!prefix || fact.sourceId !== SOURCE_ID || fact.status === "REJECTED") return fact;
    const newerObservation = [...uniqueDestinations.values()].some((destination) =>
      factPrefix(destination.id) === prefix && Date.parse(destination.observedAt) >= Date.parse(fact.observedAt));
    return newerObservation ? { ...fact, status: "STALE" } : fact;
  });

  const addedEvidence: PassportEvidence[] = [];
  const addedFacts: PassportFactObservation[] = [];
  const addedDestinationIds: string[] = [];
  for (const destination of uniqueDestinations.values()) {
    const prefix = factPrefix(destination.id);
    const evidenceId = createUniqueId("evidence", input.createId, usedIds);
    const metrics = [
      validMetric(destination.walkingDistanceMeters) ? `${Math.round(destination.walkingDistanceMeters)} м` : undefined,
      validMetric(destination.walkingMinutes) ? `${Math.ceil(destination.walkingMinutes)} мин` : undefined,
    ].filter(Boolean).join(" · ");
    addedEvidence.push({
      id: evidenceId,
      sourceId: SOURCE_ID,
      locatorKind: "TEXT_EXCERPT" as const,
      locator: destination.sourceUrl,
      excerpt: `${destination.name} · ${destination.category} · ${metrics} · ${destination.routeBasis} · ${destination.attribution}`,
    });
    const attributes: Array<{ key: string; value: string | number }> = [
      { key: "name", value: destination.name.trim() },
      { key: "category", value: destination.category },
      { key: "route_basis", value: destination.routeBasis },
      ...(validMetric(destination.walkingDistanceMeters)
        ? [{ key: "walking_distance_meters", value: Math.round(destination.walkingDistanceMeters) }] : []),
      ...(validMetric(destination.walkingMinutes)
        ? [{ key: "walking_minutes", value: Math.ceil(destination.walkingMinutes) }] : []),
    ];
    for (const attribute of attributes) {
      const factId = createUniqueId("fact", input.createId, usedIds);
      addedFacts.push({
        id: factId,
        factKey: `${prefix}.${attribute.key}`,
        scope: "COMPLEX",
        subjectId: input.passport.complex.id,
        rawValue: attribute.value,
        normalizedValue: attribute.value,
        sourceId: SOURCE_ID,
        evidenceId,
        status: "VERIFIED",
        extractionMethod: "FIELD_MAPPING",
        confidence: 1,
        observedAt: destination.observedAt,
        reviewedBy: "system:heigit",
        reviewedAt: destination.observedAt,
      });
    }
    addedDestinationIds.push(destination.id);
  }

  return {
    passport: {
      ...input.passport,
      sources: existingSource ? input.passport.sources : [...input.passport.sources, source],
      evidence: [...input.passport.evidence, ...addedEvidence],
      facts: [...existingFacts, ...addedFacts],
    },
    addedFactIds: addedFacts.map((fact) => fact.id),
    addedDestinationIds,
  };
}
