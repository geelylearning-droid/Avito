import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");

test("passport variant cards mark the readiness and critic summary as refreshable", () => {
  const rendererStart = source.indexOf("function passportRenderCopyVariant");
  const rendererEnd = source.indexOf("async function passportGenerateFromSelectedLot", rendererStart);
  const renderer = source.slice(rendererStart, rendererEnd);
  assert.ok(renderer.includes("data-passport-edit-readiness"), "readiness text must have a stable update target");
  assert.ok(renderer.includes("data-passport-edit-issue-summary"), "critic summary must have a stable update target");
});

test("a newly reviewed passport edit remains unapproved until a manager decision on its new version", () => {
  const routeStart = source.indexOf('req.url === "/api/property-passport/review-edit"');
  const routeEnd = source.indexOf('req.url === "/api/synthetic-demo"', routeStart);
  const route = source.slice(routeStart, routeEnd);
  assert.ok(route.includes("editedFromVersionId: original.id"), "the new draft must retain lineage to the edited version");
  assert.ok(route.includes("automatedChecksPassed:"), "automated checks must be reported separately");
  assert.ok(route.includes('managerDecision: "NOT_REVIEWED"'), "the new content version must start without manager approval");
  assert.ok(route.includes("publicationReady: false"), "a successful re-review must not authorize publication");
  assert.ok(route.includes('(result.newBuildAcceptance.hardBlockers?.length ?? 0) === 0'), "automated readiness must include the hard-blocker check");
  assert.ok(route.includes("saveDraft(prepared.input.property, [result.content])"), "the re-reviewed text must be persisted as its own content version");
  assert.ok(source.includes('"/api/versions/"+encodeURIComponent(versionId)+"/operator-review"'), "manager decisions must target the exact saved content version ID");
});

test("successful passport edit review refreshes all visible readiness signals", () => {
  const handlerStart = source.indexOf('const passportCopyResults=document.getElementById("passport-copy-results")');
  const handlerEnd = source.indexOf('document.getElementById("passport-copy-generate")', handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.ok(handler.includes('card.querySelector("[data-passport-edit-readiness]")'), "refresh the readiness sentence");
  assert.ok(handler.includes('card.querySelector("[data-passport-edit-issue-summary]")'), "refresh the critic summary");
  assert.ok(handler.includes('card.querySelector("[data-new-build-acceptance]")'), "refresh the acceptance report");
  assert.ok(handler.includes('passportRenderNewBuildAcceptance(data.newBuildAcceptance,data.critique?.angleConformance)'), "render the new acceptance result");
  assert.ok(handler.includes('data.complianceStatus==="PASSED"&&data.newBuildAcceptance?.status==="READY"'), "require both independent checks for ready state");
});
