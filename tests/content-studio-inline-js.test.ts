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
  assert.ok(source.includes('Правки сохранены отдельной версией.'),
    "the operator must be told that edits create a review version");
  assert.ok(source.includes('const selected=savedObjects.value'),
    "refreshing the object list must preserve the currently selected object");
});

test("Content Studio does not expose compliance verdicts as export permission", () => {
  const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");
  assert.ok(!source.includes('esc(v.complianceStatus)+\'</span>\''),
    "saved-version cards must not display a compliance permission badge");
  assert.ok(source.includes('v.selected?"Основная · ":""'),
    "selection is displayed independently from editorial diagnostics");
  assert.ok(!source.includes('v.complianceStatus==="BLOCKED"?"block"'),
    "a BLOCKED verdict must not be surfaced as an export state");
});

test("Avito conversations workspace browser JavaScript is syntactically valid", () => {
  const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");
  const html = source.match(/const avitoConversationsHtml = String\.raw\x60([\s\S]*?)\x60;/)?.[1];
  assert.ok(html, "Avito conversations workspace HTML template must exist");
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1, "conversation workspace must have one browser script");
  assert.doesNotThrow(
    () => new Script(scripts[0]![1]!, { filename: "avito-conversations-inline.js" }),
    "conversation workspace browser script must parse",
  );
  assert.ok(html.includes('fetch("/api/avito/conversations?limit="'));
  assert.ok(html.includes('fetch("/api/avito/conversations/"+encodeURIComponent(selectedId)'));
  assert.ok(html.includes("node.textContent=value"), "buyer-controlled text must be rendered as text, not HTML");
  assert.ok(!html.includes(".innerHTML"), "conversation content must never be injected as HTML");
  assert.ok(html.includes("[...data.messages].reverse()"), "newest-first API pages must render chronologically");
  assert.ok(html.includes("messagesNode.prepend(pageFragment)"), "older pages must prepend without reversing the conversation");
  assert.ok(html.includes("История неполная или требует досинхронизации"));
});
