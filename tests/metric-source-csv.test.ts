import test from "node:test";
import assert from "node:assert/strict";
import { mapMetricCsvRows, parseMetricSourceCsv } from "../src/application/experiments/metric-source-csv.js";

const csv = (rows: string[]) => Buffer.from(["listing_id,views,contacts,qualified_leads,captured_at,window_from,window_to", ...rows].join("\n"), "utf8");
const mapping = { listingId:"listing_id", views:"views", contacts:"contacts", qualifiedLeads:"qualified_leads", capturedAt:"captured_at", windowFrom:"window_from", windowTo:"window_to" } as const;
const valid = "A-1,100,8,3,2026-11-09T12:00:00Z,2026-11-01T00:00:00Z,2026-11-08T00:00:00Z";

test("parses quoted delimiters, escaped quotes, CRLF and embedded newlines", () => {
 const parsed = parseMetricSourceCsv(Buffer.from('listing_id,description\r\nA-1,"Дом, ""с видом""\nрядом"\r\n', "utf8"));
 assert.deepEqual(parsed.headers, ["listing_id", "description"]);
 assert.equal(parsed.rows[0]?.values.description, 'Дом, "с видом"\nрядом');
 assert.equal(parsed.rows[0]?.rowNumber, 2);
});

test("detects semicolon delimiter and UTF-8 BOM", () => {
 const parsed = parseMetricSourceCsv(Buffer.from("\uFEFFlisting_id;views\nA-1;10\n", "utf8"));
 assert.deepEqual(parsed.headers, ["listing_id", "views"]);
 assert.equal(parsed.delimiter, ";");
});

test("maps valid rows and creates exact source row locators", () => {
 const parsed = parseMetricSourceCsv(csv([valid]));
 const result = mapMetricCsvRows(parsed, mapping);
 assert.equal(result.ready, true);
 assert.equal(result.rows[0]?.recordLocator, "row:2");
 assert.equal(result.rows[0]?.listingId, "A-1");
 assert.equal(result.rows[0]?.qualifiedLeads, 3);
});

test("rejects invalid counts, inconsistent funnel values and invalid dates", () => {
 const parsed = parseMetricSourceCsv(csv(["A-1,-1,8,9,2026-11-09T12:00:00Z,2026-11-01T00:00:00Z,2026-11-08T00:00:00Z"]));
 const result = mapMetricCsvRows(parsed, mapping);
 assert.equal(result.ready, false);
 assert.equal(result.rows.length, 0);
 assert.ok(result.issues.length >= 2);
});

test("rejects duplicate listing IDs and blocks partial import", () => {
 const parsed = parseMetricSourceCsv(csv([valid, valid.replace("A-1", "A-1")]));
 const result = mapMetricCsvRows(parsed, mapping);
 assert.equal(result.ready, false);
 assert.deepEqual(result.duplicateListingIds, ["A-1"]);
 assert.equal(result.rows.length, 0);
});

test("rejects ambiguous headers, malformed quoting and inconsistent column counts", () => {
 assert.throws(() => parseMetricSourceCsv(Buffer.from("id,id\n1,2\n")), /повторяющиеся заголовки/);
 assert.throws(() => parseMetricSourceCsv(Buffer.from('id,value\n1,"broken\n')), /незакрытую кавычку/);
 assert.throws(() => parseMetricSourceCsv(Buffer.from("id,value\n1\n")), /другое количество колонок/);
});

test("flags potentially sensitive columns without exposing their contents", () => {
 const parsed = parseMetricSourceCsv(Buffer.from("listing_id,views,contacts,captured_at,window_from,window_to,phone\nA-1,10,1,2026-11-09T12:00:00Z,2026-11-01T00:00:00Z,2026-11-08T00:00:00Z,123456\n"));
 const result = mapMetricCsvRows(parsed, { listingId:"listing_id", views:"views", contacts:"contacts", capturedAt:"captured_at", windowFrom:"window_from", windowTo:"window_to" });
 assert.deepEqual(result.sensitiveHeaders, ["phone"]);
});
