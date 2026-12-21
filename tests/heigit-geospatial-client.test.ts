import assert from "node:assert/strict";
import test from "node:test";
import { HeiGITGeospatialClient } from "../src/integrations/geospatial/heigit-client.js";

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
}

function geocode(name = "ЖК Сосновый", locality = "Воронеж") {
  return { features: [{
    type: "Feature",
    geometry: { type: "Point", coordinates: [39.2, 51.7] },
    properties: { name, locality, country_a: "RU", confidence: 0.92, label: `${name}, ${locality}, Россия` },
  }] };
}

function poi(id: number, categoryId: number, name: string, coordinates: [number, number]) {
  return {
    type: "Feature",
    geometry: { type: "Point", coordinates },
    properties: { osm_type: 1, osm_id: id, osm_tags: { name }, category_ids: { [categoryId]: { category_name: "test" } } },
  };
}

test("geocodes in the requested city, discovers categorized POIs and batches pedestrian metrics", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const client = new HeiGITGeospatialClient({ apiKey: "test-key" }, async (input, init = {}) => {
    calls.push({ url: String(input), init });
    if (String(input).includes("/pelias/v1/search")) return jsonResponse(geocode());
    if (String(input).includes("/openpoiservice/")) return jsonResponse({
      type: "FeatureCollection",
      features: [
        poi(1, 156, "Школа № 1", [39.201, 51.701]),
        poi(2, 280, "Парк", [39.202, 51.702]),
        poi(3, 999, "Неизвестная категория", [39.203, 51.703]),
      ],
    });
    return jsonResponse({ distances: [[0, 620.4, null]], durations: [[0, 481, null]] });
  }, () => new Date("2026-12-22T00:00:00.000Z"));

  const result = await client.discoverNearbyDestinations({ complexName: "ЖК Сосновый", city: "Воронеж" });
  assert.equal(result.length, 2);
  assert.deepEqual(result.map((item) => item.category), ["SCHOOL", "PARK"]);
  assert.equal(result[0]?.walkingDistanceMeters, 620);
  assert.equal(result[0]?.walkingMinutes, 9);
  assert.equal(result[0]?.routeBasis, "PEDESTRIAN_ROUTE");
  assert.equal(result[0]?.provider, "HEIGIT_OPENROUTESERVICE");
  assert.equal(result[0]?.observedAt, "2026-12-22T00:00:00.000Z");
  assert.equal(result[0]?.sourceUrl, "https://www.openstreetmap.org/node/1");
  assert.equal(calls.length, 3);
  assert.equal(new Headers(calls[0]?.init.headers).get("authorization"), "test-key");
  const matrixBody = JSON.parse(String(calls[2]?.init.body));
  assert.deepEqual(matrixBody.sources, [0]);
  assert.deepEqual(matrixBody.destinations, [1, 2]);
  assert.deepEqual(matrixBody.metrics, ["distance", "duration"]);
  assert.equal(String(calls[0]?.url).includes("test-key"), false);
});

test("rejects a geocoding result outside the requested city instead of guessing coordinates", async () => {
  const client = new HeiGITGeospatialClient({ apiKey: "test-key" }, async () => jsonResponse(geocode("ЖК Сосновый", "Москва")));
  await assert.rejects(
    () => client.discoverNearbyDestinations({ complexName: "ЖК Сосновый", city: "Воронеж" }),
    /did not return a confident project-name match/,
  );
});

test("rejects ambiguous project geocoding results", async () => {
  const response = geocode();
  response.features.push({
    type: "Feature",
    geometry: { type: "Point", coordinates: [39.3, 51.8] },
    properties: { name: "ЖК Сосновый", locality: "Воронеж", country_a: "RU", confidence: 0.92, label: "ЖК Сосновый, Воронеж, Россия" },
  });
  const client = new HeiGITGeospatialClient({ apiKey: "test-key" }, async () => jsonResponse(response));
  await assert.rejects(
    () => client.discoverNearbyDestinations({ complexName: "ЖК Сосновый", city: "Воронеж" }),
    /ambiguous project locations/,
  );
});

test("does not turn unreachable POIs into fabricated walking metrics", async () => {
  let call = 0;
  const client = new HeiGITGeospatialClient({ apiKey: "test-key" }, async () => {
    call += 1;
    if (call === 1) return jsonResponse(geocode());
    if (call === 2) return jsonResponse({ features: [poi(1, 156, "Школа", [39.201, 51.701])] });
    return jsonResponse({ distances: [[null]], durations: [[null]] });
  });
  assert.deepEqual(await client.discoverNearbyDestinations({ complexName: "ЖК Сосновый", city: "Воронеж" }), []);
});

test("validates key and bounded search settings", () => {
  assert.throws(() => new HeiGITGeospatialClient({ apiKey: " " }), /HEIGIT_API_KEY is required/);
  assert.throws(() => new HeiGITGeospatialClient({ apiKey: "x", searchRadiusMeters: 10 }), /search radius/);
  assert.throws(() => new HeiGITGeospatialClient({ apiKey: "x", maxDestinations: 100 }), /destination limit/);
});

test("surfaces provider status without echoing response bodies or credentials", async () => {
  const client = new HeiGITGeospatialClient({ apiKey: "secret-key" }, async () => new Response("secret-key private body", { status: 429 }));
  await assert.rejects(
    () => client.discoverNearbyDestinations({ complexName: "ЖК Сосновый", city: "Воронеж" }),
    (error: unknown) => error instanceof Error && error.message === "HeiGIT request failed with HTTP 429." && !error.message.includes("secret-key"),
  );
});
