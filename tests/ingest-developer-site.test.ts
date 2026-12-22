import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { PropertyPassportDraft, PassportSource } from "../src/domain/property-passport.js";
import { ingestDeveloperSiteIntoPassport } from "../src/application/property/ingest-developer-site.js";
import { mergeNearbyDestinationsIntoPassport } from "../src/application/property/merge-nearby-destinations-into-passport.js";
import type { PropertyPassportVersionStore } from "../src/application/property/ingest-developer-site.js";
import type { RawHttpResponse } from "../src/integrations/property-collector/safe-http-fetcher.js";

const origin = "https://developer-fixture.example.org";
const fixture = (name: string) => readFileSync(new URL(`./fixtures/developer-site/${name}`, import.meta.url), "utf8");

const source: PassportSource = {
  id: "source-1",
  kind: "DEVELOPER_WEBSITE",
  authority: "OFFICIAL_DEVELOPER",
  evidenceClass: "A",
  title: "Официальный сайт застройщика",
  url: origin,
  accessStatus: "ALLOWED",
  registeredAt: "2026-12-18T12:00:00.000Z",
};

const passport: PropertyPassportDraft = {
  schemaVersion: "1.0",
  passportId: "passport-1",
  createdAt: "2026-12-18T12:00:00.000Z",
  complex: { id: "complex-1", name: "ЖК Северный парк", city: "Воронеж" },
  buildings: [{ id: "building-1", complexId: "complex-1", name: "Корпус 1" }],
  lots: [{ id: "lot-1204", buildingId: "building-1", unitReference: "1-1204" }],
  sources: [source],
  artifacts: [],
  evidence: [],
  facts: [],
  media: [],
};

test("application workflow collects, merges and persists an immutable draft without approving candidates", async () => {
  const fixtures = new Map([
    ["/", fixture("index.html")],
    ["/apartments", fixture("apartments.html")],
    ["/building-1", fixture("building-1.html")],
  ]);
  const request = async (url: URL): Promise<RawHttpResponse> => {
    const body = fixtures.get(url.pathname);
    return {
      statusCode: body ? 200 : 404,
      headers: { "content-type": "text/html; charset=utf-8" },
      body: body ?? "",
    };
  };
  let id = 0;
  let saved: Parameters<PropertyPassportVersionStore["saveVersion"]>[0] | undefined;
  let beforePersistCalled = false;
  const store: PropertyPassportVersionStore = {
    async saveVersion(input) {
      assert.equal(beforePersistCalled, true, "pre-persistence checkpoint callback must run before version persistence");
      saved = input;
      return {
        versionId: input.version.id,
        passportId: input.version.passportId,
        version: input.version.version,
        artifactCount: input.rawArtifacts.length,
        validation: { status: "NEEDS_REVIEW", issues: [] },
      };
    },
  };

  const result = await ingestDeveloperSiteIntoPassport({
    seedUrl: `${origin}/`,
    passport,
    source,
    observedAt: "2026-12-18T12:00:00.000Z",
    versionId: "passport-version-1",
    versionNumber: 1,
    createdBy: "manager-1",
    createId: (kind) => `${kind}-${++id}`,
    beforePersist: async details => {
      beforePersistCalled = true;
      assert.equal(details.passportId, passport.passportId);
      assert.equal(details.versionId, "passport-version-1");
      assert.equal(details.versionNumber, 1);
    },
    assignPage: ({ url }) => {
      if (url.endsWith("/apartments")) return { scope: "LOT", subjectId: "lot-1204" };
      if (url.endsWith("/building-1")) return { scope: "BUILDING", subjectId: "building-1" };
      return { scope: "COMPLEX", subjectId: "complex-1" };
    },
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request,
    },
  }, store);

  assert.ok(saved);
  assert.equal(beforePersistCalled, true);
  assert.equal(saved.version.status, "DRAFT");
  assert.equal(saved.version.snapshot.facts.length, result.collection.factCandidates.length);
  assert.ok(saved.version.snapshot.facts.every(fact => fact.status === "CANDIDATE"));
  assert.equal(saved.rawArtifacts.length, 3);
  assert.equal(result.passport.artifacts.length, 3);
  assert.equal(result.persistence.versionId, "passport-version-1");
  assert.ok(result.collection.discoveredDocuments.some((item) => item.url.endsWith(".pdf")));
});

const mapDestination = {
  id: "node:987", name: "Парк Победы", category: "PARK" as const,
  latitude: 51.7, longitude: 39.2, walkingDistanceMeters: 650, walkingMinutes: 9,
  routeBasis: "PEDESTRIAN_ROUTE" as const, provider: "HEIGIT_OPENROUTESERVICE" as const,
  sourceUrl: "https://www.openstreetmap.org/node/987",
  observedAt: "2026-12-18T12:00:00.000Z",
  attribution: "© openrouteservice by HeiGIT | Data from OpenStreetMap",
};

test("automatically persists optional HeiGIT observations in the same passport version", async () => {
  const fixtures = new Map([
    ["/", fixture("index.html")],
    ["/apartments", fixture("apartments.html")],
    ["/building-1", fixture("building-1.html")],
  ]);
  let id = 0;
  let saved: Parameters<PropertyPassportVersionStore["saveVersion"]>[0] | undefined;
  let providerCalls = 0;
  const store: PropertyPassportVersionStore = {
    async saveVersion(input) {
      saved = input;
      return {
        versionId: input.version.id, passportId: input.version.passportId, version: input.version.version,
        artifactCount: input.rawArtifacts.length, validation: { status: "NEEDS_REVIEW", issues: [] },
      };
    },
  };
  const result = await ingestDeveloperSiteIntoPassport({
    seedUrl: `${origin}/`, passport, source, observedAt: "2026-12-18T12:00:00.000Z",
    versionId: "passport-version-geospatial", versionNumber: 3, createdBy: "manager-1",
    createId: (kind) => `${kind}-geo-${++id}`,
    discoverNearbyDestinations: async (query) => {
      providerCalls += 1;
      assert.equal(query.complexName, passport.complex.name);
      assert.equal(query.city, passport.complex.city);
      return [mapDestination];
    },
    assignPage: () => ({ scope: "COMPLEX", subjectId: "complex-1" }),
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async url => ({
        statusCode: fixtures.has(url.pathname) ? 200 : 404,
        headers: { "content-type": "text/html; charset=utf-8" },
        body: fixtures.get(url.pathname) ?? "",
      }),
    },
  }, store);
  assert.equal(providerCalls, 1);
  assert.deepEqual(result.geospatial, { status: "ENRICHED", destinationCount: 1 });
  assert.ok(saved);
  assert.ok(saved.version.snapshot.sources.some(item => item.authority === "MAP_PROVIDER"));
  assert.ok(saved.version.snapshot.facts.some(fact => fact.factKey === "location.poi.node_987.walking_minutes"));
  assert.ok(saved.version.snapshot.facts.filter(fact => fact.factKey.startsWith("location.poi.")).every(fact => fact.status === "VERIFIED" && fact.reviewedBy === "system:heigit"));
});

test("reuses fresh passport POI evidence instead of calling the provider again", async () => {
  let mapId = 0;
  const cachedPassport = mergeNearbyDestinationsIntoPassport({
    passport,
    destinations: [mapDestination],
    createId: kind => `cached-${kind}-${++mapId}`,
  }).passport;
  const fixtures = new Map([["/", fixture("index.html")]]);
  let providerCalls = 0;
  const store: PropertyPassportVersionStore = {
    async saveVersion(input) {
      return {
        versionId: input.version.id, passportId: input.version.passportId, version: input.version.version,
        artifactCount: input.rawArtifacts.length, validation: { status: "NEEDS_REVIEW", issues: [] },
      };
    },
  };
  const result = await ingestDeveloperSiteIntoPassport({
    seedUrl: `${origin}/`, passport: cachedPassport, source, observedAt: "2026-12-19T12:00:00.000Z",
    versionId: "passport-version-cached", versionNumber: 4, createdBy: "manager-1",
    createId: (() => { let index = 0; return kind => `${kind}-cached-${++index}`; })(),
    discoverNearbyDestinations: async () => { providerCalls += 1; return []; },
    assignPage: () => ({ scope: "COMPLEX", subjectId: "complex-1" }),
    maxHtmlPages: 1,
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async url => ({
        statusCode: fixtures.has(url.pathname) ? 200 : 404,
        headers: { "content-type": "text/html; charset=utf-8" },
        body: fixtures.get(url.pathname) ?? "",
      }),
    },
  }, store);
  assert.equal(providerCalls, 0);
  assert.deepEqual(result.geospatial, { status: "CACHED", destinationCount: 1 });
});

test("refreshes a fresh POI cache when its walking metrics were rejected", async () => {
  let mapId = 0;
  const cachedPassport = mergeNearbyDestinationsIntoPassport({
    passport,
    destinations: [mapDestination],
    createId: kind => `partial-${kind}-${++mapId}`,
  }).passport;
  const partialPassport = {
    ...cachedPassport,
    facts: cachedPassport.facts.map(fact =>
      fact.factKey.endsWith(".walking_distance_meters") || fact.factKey.endsWith(".walking_minutes")
        ? { ...fact, status: "REJECTED" as const }
        : fact),
  };
  const fixtures = new Map([["/", fixture("index.html")]]);
  let providerCalls = 0;
  const store: PropertyPassportVersionStore = {
    async saveVersion(input) {
      return {
        versionId: input.version.id, passportId: input.version.passportId, version: input.version.version,
        artifactCount: input.rawArtifacts.length, validation: { status: "NEEDS_REVIEW", issues: [] },
      };
    },
  };
  const result = await ingestDeveloperSiteIntoPassport({
    seedUrl: `${origin}/`, passport: partialPassport, source, observedAt: "2026-12-19T12:00:00.000Z",
    versionId: "passport-version-partial-cache", versionNumber: 5, createdBy: "manager-1",
    createId: (() => { let index = 0; return kind => `${kind}-partial-${++index}`; })(),
    discoverNearbyDestinations: async () => { providerCalls += 1; return [mapDestination]; },
    assignPage: () => ({ scope: "COMPLEX", subjectId: "complex-1" }),
    maxHtmlPages: 1,
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async url => ({
        statusCode: fixtures.has(url.pathname) ? 200 : 404,
        headers: { "content-type": "text/html; charset=utf-8" },
        body: fixtures.get(url.pathname) ?? "",
      }),
    },
  }, store);
  assert.equal(providerCalls, 1);
  assert.deepEqual(result.geospatial, { status: "ENRICHED", destinationCount: 1 });
});

test("keeps passport intake successful when the optional geospatial provider is unavailable", async () => {
  const store: PropertyPassportVersionStore = {
    async saveVersion(input) {
      return {
        versionId: input.version.id, passportId: input.version.passportId, version: input.version.version,
        artifactCount: input.rawArtifacts.length, validation: { status: "NEEDS_REVIEW", issues: [] },
      };
    },
  };
  const result = await ingestDeveloperSiteIntoPassport({
    seedUrl: `${origin}/`, passport, source, observedAt: "2026-12-18T12:00:00.000Z",
    versionId: "passport-version-provider-down", versionNumber: 5, createdBy: "manager-1",
    createId: (() => { let index = 0; return kind => `${kind}-down-${++index}`; })(),
    discoverNearbyDestinations: async () => { throw new Error("provider unavailable"); },
    assignPage: () => ({ scope: "COMPLEX", subjectId: "complex-1" }),
    maxHtmlPages: 1,
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async () => ({ statusCode: 200, headers: { "content-type": "text/html; charset=utf-8" }, body: fixture("index.html") }),
    },
  }, store);
  assert.deepEqual(result.geospatial, { status: "UNAVAILABLE", destinationCount: 0 });
  assert.equal(result.passport.sources.some(item => item.authority === "MAP_PROVIDER"), false);
});

test("seed page assignment applies only to the root page while discovered pages remain unassigned", async () => {
  const fixtures = new Map([
    ["/", fixture("index.html")],
    ["/apartments", fixture("apartments.html")],
    ["/building-1", fixture("building-1.html")],
  ]);
  let id = 0;
  const store: PropertyPassportVersionStore = {
    async saveVersion(input) {
      return { versionId: input.version.id, passportId: input.version.passportId, version: input.version.version, artifactCount: input.rawArtifacts.length, validation: { status: "NEEDS_REVIEW", issues: [] } };
    },
  };
  const result = await ingestDeveloperSiteIntoPassport({
    seedUrl: `${origin}/`, passport, source, observedAt: "2026-12-18T12:00:00.000Z",
    versionId: "passport-version-seed-only", versionNumber: 2, createdBy: "manager-1",
    createId: kind => `${kind}-seed-${++id}`,
    seedPageAssignment: { scope: "COMPLEX", subjectId: "complex-1" },
    assignPage: () => undefined,
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async url => ({ statusCode: fixtures.has(url.pathname) ? 200 : 404, headers: { "content-type": "text/html; charset=utf-8" }, body: fixtures.get(url.pathname) ?? "" }),
    },
  }, store);
  assert.ok(result.collection.factCandidates.length > 0);
  assert.ok(result.collection.factCandidates.every(fact => fact.scope === "COMPLEX" && fact.subjectId === "complex-1"));
  assert.ok(result.collection.skipped.some(item => item.url.endsWith("/apartments")));
  assert.ok(result.collection.skipped.some(item => item.url.endsWith("/building-1")));
});

test("rejects invalid version metadata before collecting any pages", async () => {
  let calls = 0;
  const store: PropertyPassportVersionStore = {
    async saveVersion() {
      calls += 1;
      throw new Error("should not be called");
    },
  };
  await assert.rejects(() => ingestDeveloperSiteIntoPassport({
    seedUrl: `${origin}/`,
    passport,
    source,
    observedAt: "2026-12-18T12:00:00.000Z",
    versionId: "",
    versionNumber: 0,
    createdBy: "",
    createId: () => "unused",
    assignPage: () => undefined,
  }, store), /version ID/i);
  assert.equal(calls, 0);
});

test("rejects a collector source that does not match the passport's registered source record", async () => {
  let fetchCalls = 0;
  let saveCalls = 0;
  const restrictedPassport = {
    ...passport,
    sources: [{ ...source, accessStatus: "RESTRICTED" as const }],
  };
  const store: PropertyPassportVersionStore = {
    async saveVersion() {
      saveCalls += 1;
      throw new Error("should not be called");
    },
  };
  await assert.rejects(() => ingestDeveloperSiteIntoPassport({
    seedUrl: `${origin}/`,
    passport: restrictedPassport,
    source,
    observedAt: "2026-12-18T12:00:00.000Z",
    versionId: "passport-version-2",
    versionNumber: 2,
    createdBy: "manager-1",
    createId: () => "unused",
    assignPage: () => ({ scope: "COMPLEX", subjectId: "complex-1" }),
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async () => {
        fetchCalls += 1;
        return { statusCode: 200, headers: { "content-type": "text/html" }, body: fixture("index.html") };
      },
    },
  }, store), /match an ALLOWED official developer source/i);
  assert.equal(fetchCalls, 0);
  assert.equal(saveCalls, 0);
});
