import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";

test("Content Studio inline browser JavaScript is syntactically valid", () => {
  const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");
  const html = source.match(/const html = String\.raw`([\s\S]*?)`;/)?.[1];
  assert.ok(html, "Content Studio HTML template must exist");

  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length > 0, "Content Studio must contain its browser script");

  for (const [index, match] of scripts.entries()) {
    assert.ok(match[1]);
    assert.doesNotThrow(
      () => new Script(match[1]!, { filename: `content-studio-inline-${index}.js` }),
      `inline browser script ${index} must parse`,
    );
  }
});

test("promotion intelligence controls initialize independently of competitor form submission", () => {
  const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");
  const init = source.indexOf("const promotionRankForm=");
  const competitorHandler = source.indexOf('competitorForm.addEventListener("submit"');
  const refresh = source.indexOf("refreshPromotionListings();");
  assert.ok(init >= 0 && competitorHandler > init, "promotion controls must be declared before competitor submit handler");
  assert.ok(refresh >= init && refresh < competitorHandler, "own listings must load during page initialization");
});

test("promotion report exposes unified VAS, CPX, Avito Stats, CRM and finance evidence", () => {
  const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");
  assert.ok(source.includes("promotionRankStore.listIntegratedObservations()"));
  assert.ok(source.includes("promotionCpxSnapshotStore") || source.includes("cpxSnapshotStore"));
  assert.ok(source.includes("Единая история: позиция · цены Avito · расходы · результаты"));
  assert.ok(source.includes("CRM: нет событий в окне / источник не подтверждён"));
  assert.ok(source.includes("Avito Stats: нет точного окна"));
});

test("Content Studio refreshes persisted version history after manual edits", () => {
  const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");
  assert.ok(source.includes('renderVersions(historyData.versions||[])'),
    "saving edits must reload the canonical version history");
  assert.ok(source.includes('Правки сохранены отдельной версией со статусом REVIEW'),
    "the operator must be told that edits create a review version");
  assert.ok(source.includes('const selected=savedObjects.value'),
    "refreshing the object list must preserve the currently selected object");
});

test("Content Studio keeps compliance status visible when a version is selected", () => {
  const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");
  assert.ok(source.includes('esc(v.complianceStatus)+\'</span>\''),
    "the saved version's compliance status must always be rendered");
  assert.ok(source.includes('v.selected?" · ВЫБРАННЫЙ":""'),
    "selection must be displayed separately from compliance status");
  assert.ok(source.includes('v.complianceStatus==="BLOCKED"?"block":v.complianceStatus==="REVIEW"?"review":"ok"'),
    "the compliance badge must retain its status-specific visual state");
});


test("Content Studio exposes explicit operator work-time tracking without auto-publication", () => {
  const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");
  assert.ok(source.includes('id="work-log-panel"'));
  assert.ok(source.includes('id="work-log-start"'));
  assert.ok(source.includes('id="work-log-stop"'));
  assert.ok(source.includes('fetch("/api/work-log/start"'));
  assert.ok(source.includes('fetch("/api/work-log/stop"'));
  assert.ok(source.includes('workLogStore.start({operatorId:accessUsername'));
  assert.ok(source.includes('workLogStore.stop(accessUsername)'));
  assert.ok(source.includes("refreshWorkLog();"));
  assert.ok(source.includes("publication and changes on Avito"));
});
