import assert from "node:assert/strict";
import test from "node:test";
import { critiqueCopy, routeCritiqueIssue } from "../src/application/content/copy-critic.js";
import type { ContentVersion } from "../src/domain/model.js";

const at = "2026-12-19T00:00:00.000Z";

function copy(title: string, description: string): ContentVersion {
  return {
    id: "copy-critic-routing",
    propertyId: "property-1",
    title,
    description,
    sellingPoints: [],
    claims: [],
    complianceStatus: "PENDING",
    createdAt: at,
  };
}

test("copy critique routes factual, buyer-strategy, CTA, structure and language findings to the owning stage", () => {
  assert.equal(routeCritiqueIssue("unmatched_numeric_claim").repairStage, "FACTS_AND_PROVENANCE");
  assert.equal(routeCritiqueIssue("hook_not_grounded").repairStage, "BUYER_STRATEGY");
  assert.equal(routeCritiqueIssue("cta_generic").repairStage, "OFFER_AND_CTA");
  assert.equal(routeCritiqueIssue("characteristics_description_overlap").repairStage, "STRUCTURE");
  assert.equal(routeCritiqueIssue("filler_language").repairStage, "LANGUAGE");
  assert.equal(routeCritiqueIssue("external_contact_or_url").repairStage, "COMPLIANCE");
  assert.equal(routeCritiqueIssue("new_unknown_issue").repairStage, "HUMAN_REVIEW");
});

test("critique result includes actionable repair routing without changing the existing verdict", () => {
  const result = critiqueCopy(
    copy(
      "ШИКАРНАЯ КВАРТИРА",
      "Квартира с описанием характеристик объекта и подробностями для выбора. Здесь приведена информация без подтверждённых дополнительных особенностей. Напишите в чат, чтобы уточнить детали.",
    ),
    [],
  );
  const titleIssue = result.issues.find((issue) => issue.code === "title_promotional_or_empty_language");
  assert.ok(titleIssue);
  assert.equal(titleIssue.repairStage, "LANGUAGE");
  assert.ok(titleIssue.recommendedAction.length > 20);
  assert.equal(result.verdict, "REVIEW");
  assert.ok(result.issues.every((issue) => issue.repairStage && issue.recommendedAction));
});
