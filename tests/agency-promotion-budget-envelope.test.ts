import test from "node:test";
import assert from "node:assert/strict";
import { buildAgencyPromotionBudgetEnvelope } from "../src/application/promotion/agency-budget-envelope.js";

test("agency budget envelope takes the stricter daily or monthly remaining limit",()=>{
 const result=buildAgencyPromotionBudgetEnvelope({
  now:"2026-11-08T20:00:00.000Z",dailyCapKopecks:100000,monthlyCapKopecks:1000000,
  dailyExposureKopecks:30000,monthlyExposureKopecks:980000,
 });
 assert.equal(result.dailyRemainingKopecks,70000);
 assert.equal(result.monthlyRemainingKopecks,20000);
 assert.equal(result.availableAdditionalBudgetKopecks,20000);
 assert.equal(result.dayStart,"2026-11-08T00:00:00.000Z");
 assert.equal(result.monthStart,"2026-11-01T00:00:00.000Z");
});

test("daily and monthly caps already reached fail closed to zero additional budget",()=>{
 const result=buildAgencyPromotionBudgetEnvelope({
  now:"2026-11-08T20:00:00.000Z",dailyCapKopecks:100000,monthlyCapKopecks:1000000,
  dailyExposureKopecks:110000,monthlyExposureKopecks:1000000,
 });
 assert.equal(result.availableAdditionalBudgetKopecks,0);
 assert.equal(result.dailyCapReached,true);
 assert.equal(result.monthlyCapReached,true);
});

test("budget envelope rejects missing, negative, fractional, and unsafe values",()=>{
 for(const value of [-1,1.5,Number.MAX_SAFE_INTEGER+1,Number.NaN]){
  assert.throws(()=>buildAgencyPromotionBudgetEnvelope({
   now:"2026-11-08T20:00:00.000Z",dailyCapKopecks:value,monthlyCapKopecks:1000,
   dailyExposureKopecks:0,monthlyExposureKopecks:0,
  }));
 }
 assert.throws(()=>buildAgencyPromotionBudgetEnvelope({
  now:"not-a-date",dailyCapKopecks:1000,monthlyCapKopecks:1000,
  dailyExposureKopecks:0,monthlyExposureKopecks:0,
 }));
});

test("UTC period boundaries remain correct across year and month transitions",()=>{
 const result=buildAgencyPromotionBudgetEnvelope({
  now:"2026-12-31T23:59:59.000Z",dailyCapKopecks:100,monthlyCapKopecks:1000,
  dailyExposureKopecks:0,monthlyExposureKopecks:0,
 });
 assert.equal(result.dayEnd,"2027-01-01T00:00:00.000Z");
 assert.equal(result.monthEnd,"2027-01-01T00:00:00.000Z");
});
