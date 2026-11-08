import test from "node:test";
import assert from "node:assert/strict";
import { buildCompetitorSnapshot, normalizeCompetitorUrl } from "../src/application/competitive-intelligence/competitor-url.js";

test("normalizes public Avito links and removes tracking query parameters", () => {
  const a = normalizeCompetitorUrl("https://m.avito.ru/kazan/kvartiry/2-komnatnye_1234567890?utm_source=test#details");
  const b = normalizeCompetitorUrl("https://www.avito.ru/kazan/kvartiry/2-komnatnye_1234567890");
  assert.equal(a.canonicalUrl, b.canonicalUrl);
  assert.equal(a.canonicalUrlHash, b.canonicalUrlHash);
  assert.equal(a.externalItemId, "1234567890");
});

test("rejects non-Avito hosts, insecure URLs and URLs without a listing id", () => {
  assert.throws(() => normalizeCompetitorUrl("https://example.com/listing_12345678"), /только HTTPS-ссылки/);
  assert.throws(() => normalizeCompetitorUrl("http://www.avito.ru/listing_12345678"), /только HTTPS-ссылки/);
  assert.throws(() => normalizeCompetitorUrl("https://www.avito.ru/kazan/kvartiry"), /ID объявления/);
});

test("does not infer unavailable competitor metrics", () => {
  const snapshot = buildCompetitorSnapshot({
    url: "https://www.avito.ru/kazan/kvartiry_1234567890",
    city: "Казань", rooms: "2", areaSqm: "60", priceRub: "9000000",
    title: "Двухкомнатная квартира", photoCount: "8",
  }, "2026-11-08T12:00:00.000Z");
  assert.equal(snapshot.metricsObserved, false);
  assert.equal(snapshot.views, null);
  assert.equal(snapshot.contacts, null);
  assert.equal(snapshot.captureQuality, "COMPLETE");
});

test("validates numeric consistency and field lengths", () => {
  assert.throws(() => buildCompetitorSnapshot({
    url: "https://www.avito.ru/kazan/kvartiry_1234567890", floor: 18, floorsTotal: 9,
  }), /Этаж не может быть выше/);
  assert.throws(() => buildCompetitorSnapshot({
    url: "https://www.avito.ru/kazan/kvartiry_1234567890", title: "x".repeat(201),
  }), /Заголовок: превышена длина/);
});
