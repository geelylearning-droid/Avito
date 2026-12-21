import assert from "node:assert/strict";
import test from "node:test";
import { mergeNearbyDestinationsIntoPassport } from "../src/application/property/merge-nearby-destinations-into-passport.js";
import type { PropertyPassportDraft } from "../src/domain/property-passport.js";

const timestamp = "2026-12-22T09:00:00.000Z";

function passport(): PropertyPassportDraft {
  return {
    schemaVersion: "1.1",
    passportId: "passport-1",
    createdAt: timestamp,
    complex: { id: "complex-1", name: "ЖК Сосновый", city: "Воронеж" },
    buildings: [],
    lots: [],
    sources: [],
    artifacts: [],
    evidence: [],
    facts: [],
    applicability: [],
    media: [],
  };
}

function destination(overrides: Partial<{
  id: string; name: string; category: "PARK" | "SCHOOL"; observedAt: string; walkingMinutes: number;
}> = {}) {
  const id = overrides.id ?? "node:123";
  return {
    id,
    name: overrides.name ?? "Парк Победы",
    category: overrides.category ?? "PARK",
    latitude: 51.7,
    longitude: 39.2,
    walkingDistanceMeters: 650,
    walkingMinutes: overrides.walkingMinutes ?? 9,
    routeBasis: "PEDESTRIAN_ROUTE" as const,
    provider: "HEIGIT_OPENROUTESERVICE" as const,
    sourceUrl: `https://www.openstreetmap.org/${id.replace(":", "/")}`,
    observedAt: overrides.observedAt ?? timestamp,
    attribution: "© openrouteservice by HeiGIT | Data from OpenStreetMap",
  };
}

function idFactory(prefix = "first") {
  let index = 0;
  return (kind: "fact" | "evidence") => `${kind}-${prefix}-${++index}`;
}

test("stores nearby destinations as versioned candidate facts with shared source evidence", () => {
  const result = mergeNearbyDestinationsIntoPassport({
    passport: passport(),
    destinations: [destination()],
    createId: idFactory(),
  });
  assert.equal(result.passport.sources.length, 1);
  assert.equal(result.passport.sources[0]?.kind, "MAP_PROVIDER");
  assert.equal(result.passport.sources[0]?.authority, "MAP_PROVIDER");
  assert.equal(result.passport.sources[0]?.evidenceClass, "B");
  assert.equal(result.passport.evidence.length, 1);
  assert.equal(result.passport.facts.length, 5);
  assert.ok(result.passport.facts.every((fact) => fact.status === "VERIFIED" && fact.reviewedBy === "system:heigit"));
  assert.ok(result.passport.facts.every((fact) => fact.scope === "COMPLEX" && fact.subjectId === "complex-1"));
  assert.ok(result.passport.facts.every((fact) => fact.sourceId === result.passport.evidence[0]?.sourceId));
  assert.deepEqual(result.addedDestinationIds, ["node:123"]);
});

test("re-observation marks the previous map observation stale and reuses the source", () => {
  const first = mergeNearbyDestinationsIntoPassport({
    passport: passport(), destinations: [destination()], createId: idFactory(),
  });
  const second = mergeNearbyDestinationsIntoPassport({
    passport: first.passport,
    destinations: [destination({ observedAt: "2026-12-22T10:00:00.000Z", walkingMinutes: 8 })],
    createId: idFactory("second"),
  });
  assert.equal(second.passport.sources.length, 1);
  assert.equal(second.passport.facts.filter((fact) => fact.status === "STALE").length, 5);
  assert.equal(second.passport.facts.filter((fact) => fact.status === "VERIFIED").length, 5);
  assert.equal(second.passport.evidence.length, 2);
});

test("rejects malformed OSM evidence links and destinations without a real route metric", () => {
  assert.throws(() => mergeNearbyDestinationsIntoPassport({
    passport: passport(),
    destinations: [{ ...destination(), sourceUrl: "https://example.com/poi" }],
    createId: idFactory(),
  }), /incomplete or invalid/);
  assert.throws(() => mergeNearbyDestinationsIntoPassport({
    passport: passport(),
    destinations: [{ ...destination(), walkingMinutes: undefined, walkingDistanceMeters: undefined }],
    createId: idFactory(),
  }), /incomplete or invalid/);
});

test("does not overwrite a conflicting reserved source registration", () => {
  const base = passport();
  const input: PropertyPassportDraft = {
    ...base,
    sources: [...base.sources, {
      id: "source-heigit-geospatial", kind: "SECONDARY", authority: "SECONDARY",
      evidenceClass: "E", title: "Unexpected source", accessStatus: "ALLOWED", registeredAt: timestamp,
    }],
  };
  assert.throws(() => mergeNearbyDestinationsIntoPassport({
    passport: input, destinations: [destination()], createId: idFactory(),
  }), /reserved HeiGIT source ID/);
});
