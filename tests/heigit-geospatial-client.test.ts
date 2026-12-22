import assert from "node:assert/strict";
import test from "node:test";
import { HeiGITGeospatialClient } from "../src/integrations/geospatial/heigit-client.js";

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
}

function geocode(name = "ЖК Сосновый", city = "Воронеж", countrycode = "RU") {
  return { features: [{
    type: "Feature",
    geometry: { type: "Point", coordinates: [39.2, 51.7] },
    properties: { name, city, countrycode, country: "Россия", osm_type: "W", osm_id: 123 },
  }] };
}

function poi(id: number, categoryId: number, name: string, coordinates: [number, number], osmType: number | string = 1) {
  return {
    type: "Feature",
    geometry: { type: "Point", coordinates },
    properties: { osm_type: osmType, osm_id: id, osm_tags: { name }, category_ids: { [categoryId]: { category_name: "test" } } },
  };
}

test("geocodes in the requested city, discovers categorized POIs and batches pedestrian metrics", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const client = new HeiGITGeospatialClient({ apiKey: "test-key" }, async (input, init = {}) => {
    calls.push({ url: String(input), init });
    if (String(input).includes("/photon/v1/api")) return jsonResponse(geocode());
    if (String(input).includes("/openpoiservice/")) return jsonResponse({
      type: "FeatureCollection",
      features: [
        poi(1, 156, "Школа № 1", [39.201, 51.701]),
        poi(2, 280, "Парк", [39.202, 51.702], "W"),
        poi(3, 999, "Неизвестная категория", [39.203, 51.703]),
      ],
    });
    return jsonResponse({ distances: [[620.4, 810]], durations: [[481, 600]] });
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
  assert.equal(result[1]?.sourceUrl, "https://www.openstreetmap.org/way/2");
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
    /did not return an exact project\/address match/,
  );
});

test("rejects ambiguous project geocoding results", async () => {
  const response = geocode();
  response.features.push({
    type: "Feature",
    geometry: { type: "Point", coordinates: [39.3, 51.8] },
    properties: { name: "ЖК Сосновый", city: "Воронеж", countrycode: "RU", country: "Россия", osm_type: "W", osm_id: 124 },
  });
  const client = new HeiGITGeospatialClient({ apiKey: "test-key" }, async () => jsonResponse(response));
  await assert.rejects(
    () => client.discoverNearbyDestinations({ complexName: "ЖК Сосновый", city: "Воронеж" }),
    /ambiguous project locations/,
  );
});

test("uses Photon endpoint and query parameters", async () => {
  let requestedUrl = "";
  let call = 0;
  const client = new HeiGITGeospatialClient({ apiKey: "test-key" }, async (input) => {
    call += 1;
    if (call === 1) {
      requestedUrl = String(input);
      return jsonResponse(geocode());
    }
    return jsonResponse({ features: [] });
  });
  assert.deepEqual(await client.discoverNearbyDestinations({ complexName: "ЖК Сосновый", city: "Воронеж" }), []);
  const url = new URL(requestedUrl);
  assert.equal(url.pathname, "/photon/v1/api");
  assert.equal(url.searchParams.get("q"), "ЖК Сосновый, Воронеж");
  assert.equal(url.searchParams.get("countrycode"), "RU");
  assert.equal(url.searchParams.get("limit"), "5");
  assert.equal(url.searchParams.get("lang"), "ru");
});

test("rejects Photon results without an exact country match", async () => {
  const client = new HeiGITGeospatialClient({ apiKey: "test-key" }, async () => jsonResponse(geocode("ЖК Сосновый", "Воронеж", "BY")));
  await assert.rejects(
    () => client.discoverNearbyDestinations({ complexName: "ЖК Сосновый", city: "Воронеж" }),
    /did not return an exact project\/address match/,
  );
});

test("supports a supplied address using Photon structured result fields", async () => {
  const addressResult = { features: [{
    type: "Feature", geometry: { type: "Point", coordinates: [39.2, 51.7] },
    properties: { street: "улица Ленина", housenumber: "10", city: "Воронеж", countrycode: "RU", country: "Россия" },
  }] };
  const client = new HeiGITGeospatialClient({ apiKey: "test-key" }, async (input) => {
    if (String(input).includes("/photon/v1/api")) return jsonResponse(addressResult);
    if (String(input).includes("/openpoiservice/")) return jsonResponse({ features: [] });
    throw new Error("unexpected request");
  });
  assert.deepEqual(await client.discoverNearbyDestinations({
    complexName: "ЖК Сосновый", address: "улица Ленина 10", city: "Воронеж",
  }), []);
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
