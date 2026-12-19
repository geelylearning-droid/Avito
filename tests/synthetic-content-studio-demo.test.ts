import assert from "node:assert/strict";
import test from "node:test";
import { reviewSyntheticContentStudioEdit, runSyntheticContentStudioDemo } from "../src/application/content/synthetic-content-studio-demo.js";

test("Content Studio synthetic demo reuses reviewed pipeline and never creates publishable drafts", async () => {
  const result = await runSyntheticContentStudioDemo();

  assert.match(result.fixture.label, /СИНТЕТИЧЕСКИЕ ДАННЫЕ/);
  assert.equal(result.model, "deterministic-synthetic-demo");
  assert.equal(result.saved, false);
  assert.equal(result.published, false);
  assert.equal(result.variants.length, 3);
  assert.deepEqual(result.variants.map((variant) => variant.angle), [
    "FACT_FIRST", "LIFESTYLE", "INVESTMENT",
  ]);

  assert.equal(result.fixture.buyerBrief.primaryGoal, "Найти компактную квартиру с отдельной спальней и понятным общим бюджетом.");
  for (const variant of result.variants) {
    assert.ok(variant.strategyMap);
    assert.ok(variant.strategyMap.primaryArgument.length > 20);
    assert.ok(variant.strategyMap.narrativeLogic.length > 20);
    assert.equal(variant.strategyMap.buyerNeed, result.fixture.buyerBrief.primaryGoal);
    assert.ok(!variant.description.includes("42,6 м²"), "description must not repeat the structured total area");
    assert.ok(variant.usedFacts.length > 0);
    assert.ok(variant.usedFacts.every((fact) =>
      fact.source === "operator" && fact.sourceRecordId === "synthetic-demo-only"));
    assert.equal(variant.newBuildAcceptance?.status, "NEEDS_DATA");
    assert.equal(variant.complianceStatus, "BLOCKED");
  }
  const lifestyle = result.variants.find((variant) => variant.angle === "LIFESTYLE");
  assert.match(lifestyle?.description ?? "", /18,2 м²/);
  assert.match(lifestyle?.description ?? "", /13,1 м²/);
  assert.ok(lifestyle?.critique.issues.every((issue) => issue.code !== "angle_buyer_goal_supports_investment_angle"));
  const investment = result.variants.find((variant) => variant.angle === "INVESTMENT");
  const buyerGoalCheck = investment?.critique.angleConformance?.checks
    .find((check) => check.id === "BUYER_GOAL_SUPPORTS_INVESTMENT_ANGLE");
  assert.equal(buyerGoalCheck?.passed, false);
  assert.ok(investment?.critique.issues.some((issue) =>
    issue.code === "angle_buyer_goal_supports_investment_angle"));
});

test("synthetic demo re-reviews an operator-edited description without saving it", async () => {
  const edited = "Квартира с видом на парк. Напишите.";
  const result = await reviewSyntheticContentStudioEdit({
    angle: "LIFESTYLE",
    title: "Тестовый заголовок квартиры",
    description: edited,
  });

  assert.equal(result.description, edited);
  assert.equal(result.saved, false);
  assert.equal(result.published, false);
  assert.equal(result.complianceStatus, "BLOCKED");
  assert.equal(result.newBuildAcceptance.status, "NEEDS_DATA");
  assert.ok(result.critique.issues.length > 0);
  assert.ok(result.critique.issues.some((issue) => issue.code === "angle_buyer_goal_supports_investment_angle") === false);
});
