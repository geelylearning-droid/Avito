import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");
const start = source.indexOf("async function passportRefreshMarketingProfile()");
const end = source.indexOf("document.getElementById(\"passport-marketing-profile-refresh\").addEventListener", start);
const refresh = source.slice(start, end);

test("marketing profile refresh ignores stale responses after a passport or version switch", () => {
  assert.ok(source.includes("passportMarketingProfileRequestSequence=0"), "profile requests need an independent monotonic sequence");
  assert.ok(refresh.includes("const requestSequence=++passportMarketingProfileRequestSequence"), "every refresh must invalidate older requests");
  assert.ok(
    refresh.includes("requestSequence!==passportMarketingProfileRequestSequence||passportWorkspaceState?.passportId!==state.passportId||passportWorkspaceState?.version!==state.version"),
    "a late success must not render into a different passport or version",
  );
});

test("stale marketing profile failures and cleanup cannot overwrite a newer refresh", () => {
  assert.ok(
    refresh.includes("requestSequence===passportMarketingProfileRequestSequence&&passportWorkspaceState?.passportId===state.passportId&&passportWorkspaceState?.version===state.version"),
    "error status and button cleanup must both be scoped to the active request and snapshot",
  );
  assert.ok(refresh.includes("if(!state){button.disabled=false;"), "the empty workspace must leave the refresh control usable");
});
