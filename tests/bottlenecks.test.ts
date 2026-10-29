import assert from "node:assert/strict";
import test from "node:test";
import {
  compareWithCohort,
  weakestComparableStage,
} from "../src/application/analytics/bottlenecks.js";

test("finds view-to-contact weakness when sample is sufficient", () => {
  const signals = compareWithCohort(
    {
      listingId: "listing",
      impressions: 1000,
      views: 200,
      contacts: 4,
      qualifiedLeads: 2,
    },
    {
      listingId: "cohort",
      impressions: 5000,
      views: 1000,
      contacts: 100,
      qualifiedLeads: 50,
    },
  );

  const weakest = weakestComparableStage(signals);
  assert.equal(weakest?.stage, "VIEW_TO_CONTACT");
  assert.equal(weakest?.confidence, "HIGH");
  assert.ok((weakest?.relativeGap ?? 0) < 0);
});

test("small denominator cannot become a bottleneck recommendation", () => {
  const signals = compareWithCohort(
    { listingId: "listing", views: 10, contacts: 0 },
    { listingId: "cohort", views: 1000, contacts: 100 },
  );

  const signal = signals.find((x) => x.stage === "VIEW_TO_CONTACT");
  assert.equal(signal?.confidence, "INSUFFICIENT_DATA");
  assert.equal(weakestComparableStage(signals), undefined);
});
