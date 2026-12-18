import assert from "node:assert/strict";
import test from "node:test";
import { reviewNewBuildSeriesDifferentiation } from "../src/application/content/newbuild-series-differentiation.js";
import type { NewBuildIntakeProfile } from "../src/application/content/newbuild-intake.js";

const series: NewBuildIntakeProfile = {
  marketType: "NEW_BUILD",
  listingScope: "MULTI_LOT_SERIES",
  constructionStage: "UNDER_CONSTRUCTION",
  city: "Казань",
  complexName: "Тестовый ЖК",
  lots: [
    { id: "lot-1", facts: [
      { key: "areaM2", value: 54, scope: "LOT", verified: true },
      { key: "floor", value: 3, scope: "LOT", verified: true },
    ] },
    { id: "lot-2", facts: [
      { key: "areaM2", value: 61, scope: "LOT", verified: true },
      { key: "floor", value: 7, scope: "LOT", verified: true },
    ] },
  ],
  complexFacts: [],
  media: [],
};

test("series review recognizes selected-lot differentiators expressed in claims", () => {
  const result = reviewNewBuildSeriesDifferentiation(series, "lot-1", ["areaM2=54", "floor=3"]);
  assert.equal(result.status, "DISTINGUISHING_FACT_EXPRESSED");
  assert.deepEqual(result.distinguishingFactKeys, ["areaM2", "floor"]);
  assert.deepEqual(result.expressedDistinguishingFactKeys, ["areaM2", "floor"]);
});

test("series review flags another lot's verified value in the selected draft claims", () => {
  const result = reviewNewBuildSeriesDifferentiation(series, "lot-1", ["areaM2=61"]);
  assert.equal(result.status, "POSSIBLE_OTHER_LOT_FACT_LEAK");
  assert.deepEqual(result.otherLotFactLeaks, [{ lotId: "lot-2", factKey: "areaM2", factValue: "61" }]);
});

test("series review resolves feature claims that retain source fact keys", () => {
  const result = reviewNewBuildSeriesDifferentiation(series, "lot-1", ["feature1=areaM2: 54"]);
  assert.equal(result.status, "DISTINGUISHING_FACT_EXPRESSED");
  assert.deepEqual(result.expressedDistinguishingFactKeys, ["areaM2"]);
});

test("series review does not call missing comparisons unique", () => {
  const profile = { ...series, lots: [
    series.lots[0]!,
    { id: "lot-2", facts: [{ key: "floor", value: 7, scope: "LOT" as const, verified: true }] },
  ] };
  const result = reviewNewBuildSeriesDifferentiation(profile, "lot-1", ["areaM2=54"]);
  assert.equal(result.status, "INSUFFICIENT_COMPARISON_DATA");
  assert.deepEqual(result.comparableFactKeys, ["floor"]);
});

test("series review reports no differentiator when comparable facts are identical", () => {
  const profile = { ...series, lots: [
    series.lots[0]!,
    { id: "lot-2", facts: [
      { key: "areaM2", value: 54, scope: "LOT" as const, verified: true },
      { key: "floor", value: 3, scope: "LOT" as const, verified: true },
    ] },
  ] };
  const result = reviewNewBuildSeriesDifferentiation(profile, "lot-1", ["areaM2=54"]);
  assert.equal(result.status, "NO_DISTINGUISHING_FACTS");
});

test("series review is not applicable outside multi-lot mode", () => {
  const result = reviewNewBuildSeriesDifferentiation({ ...series, listingScope: "LOT" }, "lot-1", []);
  assert.equal(result.status, "NOT_APPLICABLE");
});
