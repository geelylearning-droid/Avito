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
