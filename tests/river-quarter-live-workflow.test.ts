import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const workflow = readFileSync(new URL("../.github/workflows/river-quarter-live-copywriter.yml", import.meta.url), "utf8");

test("live copywriter diagnostic cannot run on push and requires an explicit manual confirmation", () => {
  assert.match(workflow, /on:\s*\n\s+workflow_dispatch:/);
  assert.doesNotMatch(workflow, /^\s+push:/m);
  assert.match(workflow, /confirm_live_call:[\s\S]*?type:\s*boolean/);
  assert.match(workflow, /if:\s*inputs\.confirm_live_call\s*==\s*true/);
});
