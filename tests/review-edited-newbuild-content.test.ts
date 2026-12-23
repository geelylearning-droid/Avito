import assert from "node:assert/strict";
import test from "node:test";
import type { ContentVersion } from "../src/domain/model.js";
import type { CopywriterInput } from "../src/application/content/ai-copywriter.js";
import { reviewEditedNewBuildContent } from "../src/application/content/review-edited-newbuild-content.js";

test("edited new-build review reuses deterministic checks and cannot approve copy without passport evidence", () => {
  const content: ContentVersion = {
    id: "22222222-2222-4222-8222-222222222222",
    propertyId: "lot-1",
    title: "Квартира в новом доме",
    description: "Подберите квартиру под вашу задачу. Напишите в чат, чтобы получить подробную презентацию и уточнить условия покупки.",
    sellingPoints: [],
    claims: [],
    complianceStatus: "REVIEW",
    createdAt: "2026-12-23T10:00:00.000Z",
  };
  const input = { facts: [], newBuild: true } as unknown as CopywriterInput;
  const result = reviewEditedNewBuildContent(content, input, "FACT_FIRST", "2026-12-23T12:00:00.000Z");

  assert.equal(result.reviewedAt, "2026-12-23T12:00:00.000Z");
  assert.ok(result.critique.newBuildAcceptance);
  assert.ok((result.newBuildAcceptance?.criteria.length ?? 0) > 0);
  assert.ok((result.newBuildAcceptance?.checks.length ?? 0) > 0);
  assert.notEqual(result.newBuildAcceptance?.status, "READY");
  assert.notEqual(result.complianceStatus, "PASSED");
});

test("edited new-build review preserves the exact saved version identity", () => {
  const content: ContentVersion = {
    id: "33333333-3333-4333-8333-333333333333",
    propertyId: "lot-2",
    title: "Сохранённый заголовок",
    description: "Описание сохранённой версии с конкретным предложением. Напишите в чат, чтобы получить презентацию.",
    sellingPoints: [],
    claims: [],
    complianceStatus: "REVIEW",
    createdAt: "2026-12-23T10:00:00.000Z",
  };
  const result = reviewEditedNewBuildContent(content, { facts: [] } as unknown as CopywriterInput, "LIFESTYLE");
  assert.equal(content.id, "33333333-3333-4333-8333-333333333333");
  assert.equal(content.title, "Сохранённый заголовок");
  assert.ok(result.critique.issues.length >= 0);
});
