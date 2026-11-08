import test from "node:test";import assert from "node:assert/strict";import { inspectMetricWindowIntegrity } from "../src/application/ingestion/metric-window-integrity.js";
const w=(from:string,to:string)=>({id:from,listingId:"l",from,to,source:"avito",capturedAt:"2026-10-30T00:00:00Z"} as any);
test("contiguous windows expose trusted evidence interval",()=>{const x=inspectMetricWindowIntegrity("l",[w("2026-10-01","2026-10-10"),w("2026-10-10","2026-10-20")]);assert.equal(x.contiguous,true);assert.equal(x.evidenceFrom,"2026-10-01");assert.equal(x.evidenceTo,"2026-10-20");});
test("gap withholds evidence interval",()=>{const x=inspectMetricWindowIntegrity("l",[w("2026-10-01","2026-10-10"),w("2026-10-11","2026-10-20")]);assert.equal(x.contiguous,false);assert.deepEqual(x.gaps,[{from:"2026-10-10",to:"2026-10-11"}]);assert.equal(x.evidenceFrom,undefined);});
test("overlap is integrity failure",()=>{const x=inspectMetricWindowIntegrity("l",[w("2026-10-01","2026-10-12"),w("2026-10-10","2026-10-20")]);assert.equal(x.overlapping,true);assert.equal(x.contiguous,false);});
test("invalid interval fails closed",()=>assert.throws(()=>inspectMetricWindowIntegrity("l",[w("2026-10-10","2026-10-10")])));

test("offset-aware contiguous windows use chronological evidence bounds",()=>{const x=inspectMetricWindowIntegrity("l",[
 w("2026-09-30T22:00:00.000-03:00","2026-09-30T23:00:00.000-03:00"),
 w("2026-10-01T00:00:00.000Z","2026-10-01T01:00:00.000Z")
]);assert.equal(x.contiguous,true);assert.equal(x.evidenceFrom,"2026-10-01T00:00:00.000Z");assert.equal(x.evidenceTo,"2026-09-30T23:00:00.000-03:00");});
