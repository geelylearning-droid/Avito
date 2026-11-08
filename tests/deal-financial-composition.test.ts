import assert from "node:assert/strict";
import test from "node:test";
import { calculateAgencyContributionMargin } from "../src/application/analytics/deal-financial-composition.js";

test("calculates contribution margin from explicit commission and every cost category", () => {
  const result = calculateAgencyContributionMargin({
    commissionRevenueKopecks: 500000,
    directDealCostsKopecks: 20000,
    managerCompensationKopecks: 80000,
    partnerPayoutKopecks: 50000,
    otherAgencyCostsKopecks: 10000,
  });
  assert.equal(result.status, "COMPLETE");
  assert.equal(result.totalDirectCostsKopecks, 160000);
  assert.equal(result.agencyContributionMarginKopecks, 340000);
  assert.deepEqual(result.missingComponents, []);
});

test("explicit zero is a known component while an omitted component stays unknown", () => {
  const result = calculateAgencyContributionMargin({
    commissionRevenueKopecks: 100000,
    directDealCostsKopecks: 0,
    managerCompensationKopecks: 0,
    partnerPayoutKopecks: 0,
  });
  assert.equal(result.status, "INCOMPLETE");
  assert.equal(result.agencyContributionMarginKopecks, undefined);
  assert.deepEqual(result.missingComponents, ["otherAgencyCostsKopecks"]);
});

test("a fully specified deal may have negative contribution margin", () => {
  const result = calculateAgencyContributionMargin({
    commissionRevenueKopecks: 10000,
    directDealCostsKopecks: 20000,
    managerCompensationKopecks: 0,
    partnerPayoutKopecks: 0,
    otherAgencyCostsKopecks: 0,
  });
  assert.equal(result.agencyContributionMarginKopecks, -10000);
});

test("rejects negative, fractional, unsafe and non-finite component amounts", () => {
  for (const value of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => calculateAgencyContributionMargin({
      commissionRevenueKopecks: value,
      directDealCostsKopecks: 0,
      managerCompensationKopecks: 0,
      partnerPayoutKopecks: 0,
      otherAgencyCostsKopecks: 0,
    }), /Invalid financial component/);
  }
});

test("rejects overflow while summing costs", () => {
  assert.throws(() => calculateAgencyContributionMargin({
    commissionRevenueKopecks: 1,
    directDealCostsKopecks: Number.MAX_SAFE_INTEGER,
    managerCompensationKopecks: 1,
    partnerPayoutKopecks: 0,
    otherAgencyCostsKopecks: 0,
  }), /safe integer precision/);
});
