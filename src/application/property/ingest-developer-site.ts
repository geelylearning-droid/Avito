import { validatePropertyPassportDraft, type PropertyPassportDraft, type PropertyPassportVersion, type PassportSource, type PassportValidationReport } from "../../domain/property-passport.js";
import { mergeNearbyDestinationsIntoPassport, type NearbyDestinationObservation } from "./merge-nearby-destinations-into-passport.js";
import {
  collectDeveloperSiteCandidates,
  type DeveloperCollectorOptions,
} from "../../integrations/property-collector/collect-developer-site.js";
import { mergeDeveloperCollectionIntoPassport } from "../../integrations/property-collector/merge-collection-into-passport.js";
import type { SafeHtmlFetchResponse } from "../../integrations/property-collector/safe-http-fetcher.js";
export interface PropertyPassportVersionStore {
  saveVersion(input: {
    version: PropertyPassportVersion;
    rawArtifacts: readonly { artifactId: string; content: Uint8Array }[];
  }): Promise<{
    versionId: string;
    passportId: string;
    version: number;
    artifactCount: number;
    validation: PassportValidationReport;
  }>;
}

export interface IngestDeveloperSiteInput {
  seedUrl: string;
  passport: PropertyPassportDraft;
  source: PassportSource;
  observedAt: string;
  versionId: string;
  versionNumber: number;
  createdBy: string;
  assignPage: DeveloperCollectorOptions["assignPage"];
  seedPageAssignment?: DeveloperCollectorOptions["seedPageAssignment"];
  onlyAssignedPages?: DeveloperCollectorOptions["onlyAssignedPages"];
  skipSeedPage?: DeveloperCollectorOptions["skipSeedPage"];
  createId: DeveloperCollectorOptions["createId"];
  maxHtmlPages?: number;
  fetchOptions?: DeveloperCollectorOptions["fetchOptions"];
  seedPageSnapshot?: Pick<SafeHtmlFetchResponse, "finalUrl" | "body" | "bodyBytes" | "contentType">;
  strictSubjectHints?: boolean;
  allowSecondarySource?: boolean;
  beforePersist?: (details: { passportId: string; versionId: string; versionNumber: number }) => Promise<void>;
  /** Optional server-only provider. Omit when no authorized API key is configured. */
  discoverNearbyDestinations?: (input: { complexName: string; city: string; countryCode?: string }) => Promise<readonly NearbyDestinationObservation[]>;
}

export interface IngestDeveloperSiteResult {
  passport: PropertyPassportDraft;
  collection: Awaited<ReturnType<typeof collectDeveloperSiteCandidates>>;
  passportValidation: ReturnType<typeof mergeDeveloperCollectionIntoPassport>["validation"];
  persistence: Awaited<ReturnType<PropertyPassportVersionStore["saveVersion"]>>;
  geospatial: { status: "NOT_CONFIGURED" | "CACHED" | "ENRICHED" | "EMPTY" | "UNAVAILABLE"; destinationCount: number };
}

/**
 * Application workflow: collect from an approved source, merge sourced
 * candidates into the existing passport draft, then persist an immutable DRAFT
 * version and raw HTML evidence. It never approves or publishes a listing.
 */
export async function ingestDeveloperSiteIntoPassport(
  input: IngestDeveloperSiteInput,
  store: PropertyPassportVersionStore,
): Promise<IngestDeveloperSiteResult> {
  if (!input.versionId.trim() || !Number.isSafeInteger(input.versionNumber) ||
      input.versionNumber < 1 || !input.createdBy.trim()) {
    throw new Error("A version ID, positive version number and creator are required.");
  }
  const registeredSource = input.passport.sources.find((source) => source.id === input.source.id);
  const officialDeveloperSource = registeredSource?.kind === "DEVELOPER_WEBSITE" && registeredSource.authority === "OFFICIAL_DEVELOPER";
  const explicitlyAllowedSecondarySource = input.allowSecondarySource === true &&
    registeredSource?.kind === "SECONDARY" && registeredSource.authority === "SECONDARY";
  if (!registeredSource ||
      (!officialDeveloperSource && !explicitlyAllowedSecondarySource) ||
      registeredSource.accessStatus !== "ALLOWED" ||
      !registeredSource.url ||
      new URL(registeredSource.url).origin !== new URL(input.source.url ?? "").origin ||
      input.source.accessStatus !== "ALLOWED" ||
      input.source.kind !== registeredSource.kind ||
      input.source.authority !== registeredSource.authority) {
    throw new Error("The collector source must exactly match an ALLOWED official developer source registered in this passport.");
  }

  const collection = await collectDeveloperSiteCandidates(input.seedUrl, {
    source: registeredSource,
    observedAt: input.observedAt,
    assignPage: input.assignPage,
    ...(input.seedPageAssignment ? { seedPageAssignment: input.seedPageAssignment } : {}),
    ...(input.onlyAssignedPages ? { onlyAssignedPages: true } : {}),
    ...(input.skipSeedPage ? { skipSeedPage: true } : {}),
    createId: input.createId,
    artifactUploadedBy: input.createdBy,
    ...(input.seedPageSnapshot ? { seedPageSnapshot: input.seedPageSnapshot } : {}),
    ...(input.strictSubjectHints ? { strictSubjectHints: true } : {}),
    ...(input.allowSecondarySource ? { allowSecondarySource: true } : {}),
    ...(input.maxHtmlPages !== undefined ? { maxHtmlPages: input.maxHtmlPages } : {}),
    ...(input.fetchOptions ? { fetchOptions: input.fetchOptions } : {}),
  });
  const merged = mergeDeveloperCollectionIntoPassport(input.passport, collection);
  let passport = merged.passport;
  let geospatial: IngestDeveloperSiteResult["geospatial"] = { status: "NOT_CONFIGURED", destinationCount: 0 };
  if (input.discoverNearbyDestinations) {
    const referenceTime = Date.parse(input.observedAt);
    const mapSourceAllowed = passport.sources.some((source) =>
      source.id === "source-heigit-geospatial" && source.authority === "MAP_PROVIDER" && source.accessStatus === "ALLOWED");
    const observations = new Map<string, Map<number, Set<string>>>();
    if (Number.isFinite(referenceTime) && mapSourceAllowed) {
      for (const fact of passport.facts) {
        if (fact.sourceId !== "source-heigit-geospatial" ||
            ["STALE", "REJECTED", "UNKNOWN", "CONFLICTED"].includes(fact.status)) continue;
        const match = /^location\\.poi\\.(node|way|relation)_\\d+\\.(name|category|route_basis|walking_distance_meters|walking_minutes)$/.exec(fact.factKey);
        const observedTime = Date.parse(fact.observedAt);
        if (!match || !Number.isFinite(observedTime) || observedTime > referenceTime ||
            referenceTime - observedTime > 30 * 86_400_000) continue;
        const destinationId = match[0].slice(0, match[0].lastIndexOf("."));
        const byObservation = observations.get(destinationId) ?? new Map<number, Set<string>>();
        const attributes = byObservation.get(observedTime) ?? new Set<string>();
        attributes.add(fact.factKey.slice(fact.factKey.lastIndexOf(".") + 1));
        byObservation.set(observedTime, attributes);
        observations.set(destinationId, byObservation);
      }
    }
    const cachedDestinationIds = [...observations.values()].filter((byObservation) => {
      const latest = [...byObservation.entries()].sort(([left], [right]) => right - left)[0]?.[1];
      return !!latest &&
        latest.has("name") && latest.has("category") && latest.has("route_basis") &&
        (latest.has("walking_distance_meters") || latest.has("walking_minutes"));
    });
    const hasIncompleteFreshObservation = observations.size !== cachedDestinationIds.length;
    if (cachedDestinationIds.length > 0 && !hasIncompleteFreshObservation) {
      geospatial = { status: "CACHED", destinationCount: cachedDestinationIds.length };
    } else {
      try {
        const destinations = await input.discoverNearbyDestinations({
          complexName: passport.complex.name,
          city: passport.complex.city,
          countryCode: "RU",
        });
        if (destinations.length > 0) {
          const enriched = mergeNearbyDestinationsIntoPassport({ passport, destinations, createId: input.createId });
          passport = enriched.passport;
          geospatial = { status: "ENRICHED", destinationCount: enriched.addedDestinationIds.length };
        } else {
          geospatial = { status: "EMPTY", destinationCount: 0 };
        }
      } catch {
        // Geospatial enrichment is optional; it must never block the core passport intake.
        geospatial = { status: "UNAVAILABLE", destinationCount: 0 };
      }
    }
  }
  const passportValidation = validatePropertyPassportDraft(passport);
  const version: PropertyPassportVersion = {
    id: input.versionId,
    passportId: passport.passportId,
    version: input.versionNumber,
    status: "DRAFT",
    snapshot: passport,
    createdAt: input.observedAt,
    createdBy: input.createdBy,
  };
  await input.beforePersist?.({
    passportId: version.passportId,
    versionId: version.id,
    versionNumber: version.version,
  });
  const persistence = await store.saveVersion({
    version,
    rawArtifacts: collection.rawArtifacts,
  });

  return {
    passport,
    collection,
    passportValidation,
    persistence,
    geospatial,
  };
}
