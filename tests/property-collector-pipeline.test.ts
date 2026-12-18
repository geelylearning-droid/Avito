import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { discoverRelevantPages } from "../src/integrations/property-collector/page-discovery.js";
import { fetchPublicHtml, type ResolvedPublicAddress } from "../src/integrations/property-collector/safe-http-fetcher.js";
import { toPassportFactCandidate } from "../src/integrations/property-collector/passport-candidate-adapter.js";
import { extractStructuredPropertyPage } from "../src/integrations/property-collector/structured-page-extractor.js";

const origin = "https://developer-fixture.example.org";
const publicAddress: ResolvedPublicAddress[] = [{ address: "93.184.216.34", family: 4 }];
const fixture = (name: string) => readFileSync(new URL(`./fixtures/developer-site/${name}`, import.meta.url), "utf8");

test("synthetic developer site flows through discovery, safe fetch, extraction and scoped passport candidates", async () => {
  const fixtures = new Map([
    ["/", fixture("index.html")],
    ["/apartments", fixture("apartments.html")],
    ["/building-1", fixture("building-1.html")],
  ]);
  const request = async (url: URL) => {
    const body = fixtures.get(url.pathname);
    if (!body) return { statusCode: 404, headers: { "content-type": "text/html" }, body: "" };
    return { statusCode: 200, headers: { "content-type": "text/html; charset=utf-8" }, body };
  };

  const seed = await fetchPublicHtml(`${origin}/`, {
    resolveHost: async () => publicAddress,
    request,
  });
  const discovered = discoverRelevantPages(seed.body, seed.finalUrl);
  assert.deepEqual(discovered.map((page) => page.url), [
    `${origin}/apartments`,
    `${origin}/documents/declaration.pdf`,
    `${origin}/building-1`,
  ]);

  const fetchedPages: Array<{ url: string; html: string }> = [];
  for (const candidate of discovered.filter((page) => page.kind === "HTML_PAGE")) {
    const page = await fetchPublicHtml(candidate.url, {
      resolveHost: async () => publicAddress,
      request,
    });
    fetchedPages.push({ url: page.finalUrl, html: page.body });
  }
  assert.equal(fetchedPages.length, 2);

  const complexExtraction = extractStructuredPropertyPage(seed.body, seed.finalUrl);
  const lotPage = fetchedPages.find((page) => page.url.endsWith("/apartments"));
  const buildingPage = fetchedPages.find((page) => page.url.endsWith("/building-1"));
  assert.ok(lotPage);
  assert.ok(buildingPage);

  const lotExtraction = extractStructuredPropertyPage(lotPage.html, lotPage.url);
  const buildingExtraction = extractStructuredPropertyPage(buildingPage.html, buildingPage.url);
  const complexName = complexExtraction.candidates.find((item) => item.fieldKey === "property.name" && item.subjectHint === "COMPLEX");
  const lotArea = lotExtraction.candidates.find((item) => item.fieldKey === "property.area" && item.subjectHint === "LOT");
  const buildingName = buildingExtraction.candidates.find((item) => item.fieldKey === "property.name" && item.subjectHint === "BUILDING");
  assert.ok(complexName);
  assert.ok(lotArea);
  assert.ok(buildingName);

  const context = (id: string, scope: "COMPLEX" | "BUILDING" | "LOT", subjectId: string) => ({
    id,
    scope,
    subjectId,
    sourceId: "source-developer",
    evidenceId: `evidence-${id}`,
    observedAt: "2026-12-18T12:00:00.000Z",
  });
  const complexFact = toPassportFactCandidate(complexName, context("fact-complex", "COMPLEX", "complex-1"));
  const lotFact = toPassportFactCandidate(lotArea, context("fact-lot", "LOT", "lot-1"));
  const buildingFact = toPassportFactCandidate(buildingName, context("fact-building", "BUILDING", "building-1"));

  assert.equal(complexFact.status, "CANDIDATE");
  assert.equal(complexFact.scope, "COMPLEX");
  assert.equal(lotFact.factKey, "lot.total_area");
  assert.equal(lotFact.normalizedValue, "42.6");
  assert.equal(lotFact.subjectId, "lot-1");
  assert.equal(buildingFact.scope, "BUILDING");
  assert.equal(buildingFact.subjectId, "building-1");
  assert.ok([complexFact, lotFact, buildingFact].every((fact) => fact.status === "CANDIDATE"));
});
