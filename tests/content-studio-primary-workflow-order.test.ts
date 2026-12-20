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
  assert.ok(approvalPanel, "the legacy approval panel remains addressable for compatibility");
  assert.match(approvalPanel[0], /\bhidden\b/, "passport-wide manager approval must not appear as an operator step");

  const introStart = source.indexOf('<section id="newbuild-workflow-intro"');
  const introEnd = source.indexOf("</section>", introStart);
  const intro = source.slice(introStart, introEnd);
  assert.ok(intro.includes("работа с фактами"), "the workflow should describe fact handling without framing it as a publication check");
  assert.ok(intro.includes("4. Редактура и экспорт"), "the final operator stage should focus on editing and export");

  const leadMagnetStart = source.indexOf('id="passport-lead-magnet-panel"');
  const leadMagnetEnd = source.indexOf("</details>", leadMagnetStart);
  const leadMagnet = source.slice(leadMagnetStart, leadMagnetEnd);
  assert.ok(leadMagnet.includes("Привязка материала необязательна"), "an optional buyer offer must not imply a separate passport approval requirement");
});
