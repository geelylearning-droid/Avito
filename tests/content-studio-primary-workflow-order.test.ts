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
