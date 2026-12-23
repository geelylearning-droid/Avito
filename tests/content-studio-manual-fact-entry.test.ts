import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");

test("passport fact registry exposes a provenance-aware manual candidate form", () => {
  assert.ok(source.includes('id="passport-manual-fact-panel"'));
  assert.ok(source.includes('id="passport-manual-fact-key"'));
  assert.ok(source.includes('id="passport-manual-fact-subject"'));
  assert.ok(source.includes('id="passport-manual-fact-origin"'));
  assert.ok(source.includes('id="passport-manual-fact-save"'));
  assert.ok(source.includes("passportRenderManualFactOptions();"));
  assert.ok(source.includes('COMPLEX|avito.NewDevelopmentId'));
  assert.ok(source.includes('BUILDING|avito.NewDevelopmentId'));
  assert.ok(source.includes("явной применимости к квартире"));
});

test("manual fact API is version-bound and stores a candidate before manager review", () => {
  const start = source.indexOf('const passportManualFactMatch = req.method === "POST"');
  const end = source.indexOf('const passportReviewMatch', start);
  const route = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(route.includes('facts$'));
  assert.ok(route.includes("latest.version !== Number(raw.expectedVersion)"));
  assert.ok(route.includes('latest.status !== "DRAFT"'));
  assert.ok(route.includes("addPassportFact("));
  assert.ok(route.includes('status: "DRAFT" as const'));
  assert.ok(route.includes("version: latest.version + 1"));
  assert.ok(route.includes("store.saveVersion({ version, rawArtifacts: [] })"));
  assert.ok(route.includes('status: "CANDIDATE"') === false, "candidate status is set by the domain operation");
  assert.ok(route.includes('sendJson(res, 409'));
});

test("manual fact controls initialize for both passport reopen paths and refresh when inventory changes", () => {
  const historyStart = source.indexOf("async function openPassportForHistory");
  const historyEnd = source.indexOf("function passportExportStatusText", historyStart);
  assert.ok(source.slice(historyStart, historyEnd).includes("passportRenderManualFactOptions()"));
  const directStart = source.indexOf('document.getElementById("passport-open").addEventListener');
  const directEnd = source.indexOf('passportCreateButton.addEventListener', directStart);
  assert.ok(source.slice(directStart, directEnd).includes("passportRenderManualFactOptions()"));
  const subjectStart = source.indexOf('document.getElementById("passport-subject-add").addEventListener');
  const subjectEnd = source.indexOf("function passportRenderCopyLotOptions()", subjectStart);
  assert.ok(source.slice(subjectStart, subjectEnd).includes("passportRenderManualFactOptions()"));
});

test("manual fact endpoint uses a valid pathname regular expression", () => {
  const start = source.indexOf('const passportManualFactMatch = req.method === "POST"');
  const end = source.indexOf("if (passportManualFactMatch)", start);
  const route = source.slice(start, end);
  assert.ok(route.includes('? /^\\/api\\/property-passport\\/([A-Za-z0-9_-]+)\\/facts$/.exec'));
  assert.ok(!route.includes('^\\\\/api'), "route regex must not escape its delimiter twice");
});
