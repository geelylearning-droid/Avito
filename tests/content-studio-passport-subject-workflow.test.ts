import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");

test("passport workspace exposes an explicit multi-building and multi-lot addition flow", () => {
  assert.ok(source.includes('id="passport-subject-addition"'));
  assert.ok(source.includes('id="passport-subject-building"'));
  assert.ok(source.includes('id="passport-subject-new-building"'));
  assert.ok(source.includes('id="passport-subject-lot-reference"'));
  assert.ok(source.includes("passportRenderSubjectOptions();"));
  const createStart = source.indexOf('passportCreateButton.addEventListener("click"');
  const createEnd = source.indexOf("function passportRenderDeveloperPageMappings", createStart);
  assert.ok(source.slice(createStart, createEnd).includes("passportRenderSubjectOptions()"), "new passports must initialize the building selector");
  assert.ok(source.includes("passportRenderCopyLotOptions();"));
});

test("subject addition is version-bound and persists an immutable successor passport version", () => {
  const start = source.indexOf('const passportSubjectsMatch = req.method === "POST"');
  const end = source.indexOf('const passportLeadMagnetMatch', start);
  const route = source.slice(start, end);
  assert.ok(start >= 0 && end > start, "subject endpoint must exist before other passport mutations");
  assert.ok(route.includes("subjects$"));
  assert.ok(route.includes("latest.version !== Number(raw.expectedVersion)"));
  assert.ok(route.includes('latest.status !== "DRAFT"'));
  assert.ok(route.includes("addPassportSubject("));
  assert.ok(route.includes("version: latest.version + 1"));
  assert.ok(route.includes("store.saveVersion({ version, rawArtifacts: [] })"));
  assert.ok(route.includes("sendJson(res, 409"), "stale or concurrent writes must fail closed");
});

test("subject addition refreshes the selected lot, applicability and readiness from the returned passport snapshot", () => {
  const start = source.indexOf('document.getElementById("passport-subject-add").addEventListener');
  const end = source.indexOf("function passportRenderCopyLotOptions()", start);
  const handler = source.slice(start, end);
  assert.ok(handler.includes("expectedVersion"));
  assert.ok(handler.includes("passportWorkspaceState?.version!==expectedVersion"));
  assert.ok(handler.includes("passportWorkspaceState.passport=data.passport"));
  assert.ok(handler.includes("passportRenderApplicability()"));
  assert.ok(handler.includes("passportRenderCopyLotOptions()"));
  assert.ok(handler.includes("if(passportArtifactId)await passportLoadStoredDocxExtraction(passportArtifactId)"), "existing DOCX mapping choices must refresh after adding a new building or apartment");
  assert.ok(handler.includes("if(data.lotId)"), "the newly added apartment should become the selected lot");
  assert.ok(handler.includes("await passportRefreshVersions()"));
  assert.ok(handler.includes("await passportRefreshFactRegistry()"));
});
