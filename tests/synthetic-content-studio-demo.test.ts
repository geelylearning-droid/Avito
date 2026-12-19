import assert from "node:assert/strict";
import test from "node:test";
import { runSyntheticContentStudioDemo } from "../src/application/content/synthetic-content-studio-demo.js";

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

  for (const variant of result.variants) {
    assert.ok(variant.strategyMap);
    assert.ok(variant.strategyMap.primaryArgument.length > 20);
    assert.ok(variant.strategyMap.narrativeLogic.length > 20);
    assert.ok(variant.usedFacts.length > 0);
    assert.ok(variant.usedFacts.every((fact) =>
      fact.source === "operator" && fact.sourceRecordId === "synthetic-demo-only"));
    assert.equal(variant.newBuildAcceptance?.status, "NEEDS_DATA");
    assert.equal(variant.complianceStatus, "BLOCKED");
  }
});
