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

test("demo preview browser JavaScript is syntactically valid and served from an isolated route", () => {
  const page = readFileSync(new URL("../docs/demo/index.html", import.meta.url), "utf8");
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length > 0, "demo page must contain its browser script");
  for (const [index, match] of scripts.entries()) {
    assert.ok(match[1]);
    assert.doesNotThrow(
      () => new Script(match[1]!, { filename: `demo-preview-${index}.js` }),
      `demo browser script ${index} must parse`,
    );
  }

  const server = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");
  assert.ok(server.includes('req.url === "/demo"') || server.includes('req.url === "/api/demo/catalog"'));
  assert.ok(server.includes('req.url === "/demo"') || server.includes('req.url === "/api/demo/catalog"'));
  assert.ok(server.includes("demoCatalog.publication_allowed !== false"));
  assert.ok(server.includes("demoCatalog.properties.length !== 20"));
});
