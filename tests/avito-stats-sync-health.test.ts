import test from "node:test";import assert from "node:assert/strict";import { assessAvitoStatsSyncHealth } from "../src/application/ingestion/avito-stats-sync-health.js";
const run=(status:"SUCCEEDED"|"FAILED"|"RUNNING",startedAt:string,completedAt?:string)=>({status,startedAt,completedAt,requested:1,received:1,saved:1});
test("no history is unknown",()=>assert.equal(assessAvitoStatsSyncHealth([],"2026-10-30T12:00:00Z").status,"UNKNOWN"));
test("recent success is healthy",()=>assert.equal(assessAvitoStatsSyncHealth([run("SUCCEEDED","2026-10-30T10:00:00Z","2026-10-30T10:05:00Z")],"2026-10-30T12:00:00Z").status,"HEALTHY"));
test("running sync is degraded",()=>assert.equal(assessAvitoStatsSyncHealth([run("RUNNING","2026-10-30T12:00:00Z")],"2026-10-30T12:01:00Z").reason,"sync_still_running"));
test("recent failure after success is degraded",()=>{const x=assessAvitoStatsSyncHealth([run("FAILED","2026-10-30T12:00:00Z"),run("SUCCEEDED","2026-10-30T10:00:00Z","2026-10-30T10:05:00Z")],"2026-10-30T12:01:00Z");assert.equal(x.status,"DEGRADED");assert.equal(x.consecutiveFailures,1)});
test("old success is stale",()=>assert.equal(assessAvitoStatsSyncHealth([run("SUCCEEDED","2026-10-28T00:00:00Z","2026-10-28T00:05:00Z")],"2026-10-30T12:00:00Z").reason,"last_success_stale"));
