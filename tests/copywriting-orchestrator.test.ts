import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCopywritingOrchestrationPlan,
  resolveCopywritingSkills,
} from "../src/application/content/copywriting-orchestrator.js";

test("orchestrator always selects the editorial core without running every specialist", () => {
  const skills = resolveCopywritingSkills({ requiredAngles: ["FACT_FIRST"], allowedFacts: {} });
  assert.ok(skills.includes("FACT_GOVERNANCE"));
  assert.ok(skills.includes("REFERENCE_CRAFT"));
  assert.ok(skills.includes("HEADLINE"));
  assert.ok(skills.includes("TRUST_AND_AGENT"));
  assert.ok(skills.includes("EDITORIAL_FINISH"));
  assert.ok(!skills.includes("NEW_BUILD_OFFER"));
  assert.ok(!skills.includes("BUYER_JTBD"));
});

test("buyer-task skill also activates from audience or research context without a formal brief", () => {
  const skills = resolveCopywritingSkills({
    requiredAngles: ["FACT_FIRST"],
    allowedFacts: { bedroomCount: 2 },
    audience: "Покупатель, которому нужна отдельная спальня",
  });
  assert.ok(skills.includes("BUYER_JTBD"));
});

test("new-build plan adds narrative and owner-selected lead-magnet skills", () => {
  const plan = buildCopywritingOrchestrationPlan({
    newBuild: true,
    requiredAngles: ["FACT_FIRST", "LIFESTYLE"],
    allowedFacts: { bedroomAreaM2: 14.2, kitchenAreaM2: 19.6 },
    displayedCharacteristics: ["Цена", "Название ЖК"],
    buyerBrief: {
      audienceContext: "Пара с ребёнком",
      primaryGoal: "Разделить спальни и сохранить общую зону",
      concerns: ["Не хватает личного пространства"],
    },
  });
  assert.ok(plan.skills.includes("BUYER_JTBD"));
  assert.ok(plan.skills.includes("NARRATIVE_ARCHITECTURE"));
  assert.ok(plan.skills.includes("NEW_BUILD_OFFER"));
  assert.match(plan.instructions, /Already displayed structured characteristics:/i);
  assert.match(plan.instructions, /use exactly the owner-selected primary lead magnet passed for this lot/i);
  assert.match(plan.instructions, /If no valid owner-selected asset is supplied, do not invent a file or service/i);
  assert.match(plan.instructions, /explicit Buyer Brief/i);
});

test("missing agent profile never creates a fabricated broker block", () => {
  const plan = buildCopywritingOrchestrationPlan({
    newBuild: true,
    requiredAngles: ["FACT_FIRST"],
    allowedFacts: {},
  });
  assert.match(plan.instructions, /only when a real configured agent profile/i);
  assert.match(plan.instructions, /Never invent identity/i);
});
