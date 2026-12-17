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


test("publication readiness renders before later card status labels are initialized", () => {
  const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");
  const start = source.indexOf("function renderReadiness(){");
  const end = source.indexOf('form.addEventListener("input",renderReadiness)', start);
  const passportMatcher = source.indexOf("function passportValueMatches", end);
  const initialRender = source.lastIndexOf("renderReadiness();", passportMatcher);
  const statusLabels = source.indexOf("const statusLabels=");

  assert.ok(start >= 0 && end > start, "readiness renderer must exist");
  assert.ok(initialRender > end && initialRender < statusLabels, "readiness is initially rendered before card labels");
  assert.doesNotMatch(source.slice(start, end), /statusLabels/, "readiness renderer must not read a later const during initialization");
});

test("bulk mapping progress and previews are rendered from text-only server data", () => {
  const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");
  const start = source.indexOf("async function loadBulkBatchDetail");
  const end = source.indexOf("let bulkImportIdempotencyKey", start);
  const detail = source.slice(start, end);
  assert.ok(start >= 0 && end > start, "bulk batch detail renderer must exist");
  assert.ok(detail.includes("mappingCounts.APPLIED"));
  assert.ok(detail.includes("item.mappedFields"));
  assert.ok(detail.includes("item.fieldProvenance"));
  assert.ok(detail.includes("item.mappingIssues"));
  assert.match(detail, /mapped\.textContent=/);
  assert.match(detail, /line\.textContent=/);
  assert.doesNotMatch(detail, /innerHTML/);
});

test("demo preview browser JavaScript is syntactically valid and served from an isolated route", () => {
  const page = readFileSync(new URL("../docs/demo/index.html", import.meta.url), "utf8");
  const scripts = [...page.matchAll(/<script>([\\s\\S]*?)<\\/script>/g)];
  assert.ok(scripts.length > 0, "demo page must contain its browser script");
  for (const [index, match] of scripts.entries()) {
    assert.ok(match[1]);
    assert.doesNotThrow(
      () => new Script(match[1]!, { filename: `demo-preview-${index}.js` }),
      `demo browser script ${index} must parse`,
    );
  }

  const server = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");
  assert.ok(server.includes('req.url === "/demo"'));
  assert.ok(server.includes('req.url === "/api/demo/catalog"'));
  assert.ok(server.includes("demoCatalog.publication_allowed !== false"));
  assert.ok(server.includes("demoCatalog.properties.length !== 20"));
});
