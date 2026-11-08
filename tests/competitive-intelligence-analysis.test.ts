import test from "node:test";
import assert from "node:assert/strict";
import { analyzeCompetitors, type CompetitorObservation } from "../src/application/competitive-intelligence/analyze-competitors.js";

const base: CompetitorObservation = {
  id: "a", observedAt: "2026-11-08T10:00:00Z", city: "Казань", district: "Центр",
  propertyType: "apartment", rooms: 2, areaSqm: 60, priceRub: 9_000_000,
  title: "Двухкомнатная квартира", description: "Описание объекта ".repeat(40),
  photoCount: 10, searchQuery: "2-комнатная квартира центр", searchPosition: 2,
  views: null, contacts: null, metricsObserved: false
};

test("keeps visibility separate from popularity and conversion", () => {
  const result = analyzeCompetitors([
    {...base, id:"a", searchPosition:1},
    {...base, id:"b", searchPosition:3},
    {...base, id:"c", searchPosition:5}
  ]);
  assert.equal(result.sampleSize, 3);
  assert.equal(result.assessed[0]!.visibility, "strong");
  assert.equal(result.assessed[2]!.visibility, "weak");
  assert.equal(result.assessed[0]!.popularity, "unknown");
  assert.equal(result.assessed[0]!.conversionRate, null);
});

test("calculates conversion only when source explicitly provides views and contacts", () => {
  const result = analyzeCompetitors([
    {...base, id:"a", views:100, contacts:5, metricsObserved:true},
    {...base, id:"b", views:200, contacts:4, metricsObserved:true},
    {...base, id:"c", views:null, contacts:9, metricsObserved:false}
  ]);
  assert.equal(result.assessed[0]!.conversionRate, 0.05);
  assert.equal(result.assessed[2]!.conversionRate, null);
});

test("excludes incompatible property segments", () => {
  const result = analyzeCompetitors([
    {...base, id:"a"},
    {...base, id:"b", rooms:1},
    {...base, id:"c", city:"Самара"}
  ]);
  assert.equal(result.sampleSize, 1);
  assert.equal(result.confidence, "low");
  assert.ok(result.limitations.some(x => x.includes("Меньше трёх")));
});

test("does not present content features as proof of performance", () => {
  const result = analyzeCompetitors([
    {...base, id:"a"}, {...base, id:"b"}, {...base, id:"c"}
  ]);
  assert.ok(result.assessed[0]!.contentSignals.includes("развёрнутый фотонабор"));
  assert.ok(result.limitations.some(x => x.includes("не доказывают влияние контента")));
});


test("builds separate cohort reports for different cities and room counts", async () => {
  const { analyzeCompetitorCohorts } = await import("../src/application/competitive-intelligence/analyze-competitors.js");
  const reports = analyzeCompetitorCohorts([
    {...base, id:"k1"}, {...base, id:"k2", searchPosition:3}, {...base, id:"k3", searchPosition:4},
    {...base, id:"s1", city:"Самара"}, {...base, id:"s2", city:"Самара"}, {...base, id:"s3", city:"Самара"},
    {...base, id:"studio", rooms:0}
  ]);
  assert.equal(reports.length, 3);
  assert.equal(reports[0]!.insight.sampleSize, 3);
  assert.ok(reports.some(x => x.insight.segment.includes("Казань")));
  assert.ok(reports.some(x => x.insight.segment.includes("Самара")));
  assert.ok(reports.some(x => x.insight.segment.includes("0 комн.")));
});

test("does not create cohorts from observations missing city, type or rooms", async () => {
  const { analyzeCompetitorCohorts } = await import("../src/application/competitive-intelligence/analyze-competitors.js");
  const reports = analyzeCompetitorCohorts([
    {...base, city:null}, {...base, propertyType:null}, {...base, rooms:null}
  ]);
  assert.equal(reports.length, 0);
});
