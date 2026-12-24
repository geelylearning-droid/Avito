import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");

test("the passport-first operator journey is not preceded or interrupted by optional analytics", () => {
  const introStart = source.indexOf('<section id="newbuild-workflow-intro"');
  const introEnd = source.indexOf("</section>", introStart);
  const intro = source.slice(introStart, introEnd);
  assert.ok(introStart >= 0 && introEnd > introStart, "the primary workflow navigation must exist");
  assert.ok(!intro.includes('href="#listing-analytics"'), "optional analytics must not appear in primary workflow navigation");

  const passport = source.indexOf('<section id="passport-workspace"');
  const advanced = source.indexOf('<details class="photo-panel advanced-tools" id="advanced-tools">');
  const analytics = source.indexOf('<section id="listing-analytics"');
  const history = source.indexOf('<section class="photo-panel" id="content-version-history"', advanced);
  assert.ok(passport >= 0 && advanced > passport, "the passport workspace must precede secondary tools");
  assert.ok(analytics > advanced && history > analytics, "listing analytics must live inside the secondary tools section");
  const advancedSlice = source.slice(advanced, history);
  assert.ok(advancedSlice.includes('<div class="advanced-tools-content"'), "secondary tools content wrapper must remain intact");
  assert.ok(advancedSlice.includes('id="listing-analytics"'), "the existing analytics workspace must be preserved");
});

test("the owner workflow does not expose a manager passport-approval step", () => {
  const approvalPanel = source.match(/<div class="result"[^>]*id="passport-approval-panel"[^>]*>/);
  assert.equal(approvalPanel, null, "the manager approval panel must be absent from the operator interface");

  const introStart = source.indexOf('<section id="newbuild-workflow-intro"');
  const introEnd = source.indexOf("</section>", introStart);
  const intro = source.slice(introStart, introEnd);
  assert.ok(intro.includes("Создайте или откройте паспорт ЖК"), "the first step should tell the operator exactly how to begin");
  assert.ok(intro.includes('href="#passport-fact-registry-details">2. Факты и источники</a>'), "the facts navigation must target the visible disclosure rather than hidden contents");
  assert.ok(intro.includes("4. Редактура и экспорт"), "the editing and export stage should remain explicit");
  assert.ok(intro.includes('href="#passport-version-history">5. История версий</a>'), "the final stage should describe version history without duplicating export");

  const leadMagnetStart = source.indexOf('id="passport-lead-magnet-panel"');
  const leadMagnetEnd = source.indexOf("</details>", leadMagnetStart);
  const leadMagnet = source.slice(leadMagnetStart, leadMagnetEnd);
  assert.ok(leadMagnet.includes("Без выбранного материала черновик можно создавать, редактировать и экспортировать, но он не будет READY"), "an absent presentation file must not block drafting or export");
});


test("passport intake UI does not promise name-only search before a compliant source exists", () => {
  const intakeStart = source.indexOf('<section class="result" id="passport-autointake"');
  const intakeEnd = source.indexOf("</section>", intakeStart);
  const intake = source.slice(intakeStart, intakeEnd);
  assert.ok(intakeStart >= 0 && intakeEnd > intakeStart, "the one-input passport intake must remain visible");
  assert.ok(intake.includes("Поиск только по названию ЖК не подключён"), "the current name-search limitation must be explicit");
  assert.ok(intake.includes("Публичная ссылка на страницу ЖК или проекта"), "the supported input must be described as a public project URL");
  assert.ok(!intake.includes("Название ЖК или ссылка на страницу проекта"), "the UI must not imply that name-only search works");
  assert.ok(!intake.includes("ЖК Речной парк или https://"), "the placeholder must not suggest an unsupported name-only path");
});


test("single-apartment generation is the primary action and batch generation is optional", () => {
  const generationStart = source.indexOf('id="passport-copy-generation"');
  const resultsStart = source.indexOf('id="passport-copy-results"', generationStart);
  const generation = source.slice(generationStart, resultsStart);
  assert.ok(generationStart >= 0 && resultsStart > generationStart, "the passport-backed generation stage must exist");
  assert.match(generation, /class="primary" id="passport-copy-generate"[^>]*>Создать основной черновик/);
  const batchStart = generation.indexOf('<details class="result batch-generation"');
  const batchButton = generation.indexOf('id="passport-copy-generate-batch"', batchStart);
  const batchSummary = generation.indexOf("Массовая генерация — все квартиры паспорта", batchStart);
  assert.ok(batchStart >= 0 && batchSummary > batchStart && batchButton > batchSummary, "batch generation must stay inside its own explanatory disclosure");
  assert.doesNotMatch(generation.slice(batchStart, batchButton), /<details[^>]*\bopen\b/, "batch generation must be collapsed by default");
});
