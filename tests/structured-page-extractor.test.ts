import assert from "node:assert/strict";
import test from "node:test";
import { extractStructuredPropertyPage } from "../src/integrations/property-collector/structured-page-extractor.js";

test("extracts JSON-LD property fields with field-level source locators", () => {
  const html = `
    <script type="application/ld+json">
      {
        "@context": "https://schema.org",
        "@type": "Apartment",
        "name": "Квартира в ЖК Север",
        "numberOfRooms": 2,
        "floorSize": { "@type": "QuantitativeValue", "value": 54.2, "unitCode": "MTK" },
        "offers": { "@type": "Offer", "price": "8950000", "priceCurrency": "RUB" },
        "address": { "@type": "PostalAddress", "addressLocality": "Воронеж" }
      }
    </script>`;
  const result = extractStructuredPropertyPage(html, "https://developer.example/lot/42");
  assert.equal(result.diagnostics.jsonLdBlocks, 1);
  assert.ok(result.candidates.some((item) => item.fieldKey === "property.name" && item.value === "Квартира в ЖК Север"));
  assert.ok(result.candidates.some((item) => item.fieldKey === "property.area" && item.value === "54.2"));
  assert.ok(result.candidates.some((item) => item.fieldKey === "property.price" && item.value === "8950000"));
  assert.ok(result.candidates.every((item) => item.locator.includes("script[type=application/ld+json]")));
});

test("supports JSON-LD graphs and classifies a developer organization separately", () => {
  const html = `<script type="application/ld+json">{
    "@graph": [
      { "@type": "Organization", "name": "Застройщик Развитие" },
      { "@type": "ApartmentComplex", "name": "ЖК Метрополь", "description": "Жилой комплекс" }
    ]
  }</script>`;
  const result = extractStructuredPropertyPage(html, "https://developer.example/metropol");
  assert.ok(result.candidates.some((item) => item.fieldKey === "property.name" && item.subjectHint === "DEVELOPER"));
  assert.ok(result.candidates.some((item) => item.fieldKey === "property.name" && item.subjectHint === "COMPLEX"));
});

test("reads Open Graph metadata and decodes common HTML entities", () => {
  const html = `
    <meta property="og:title" content="ЖК Метрополь &amp; квартиры">
    <meta property="og:description" content="Планировки &quot;от&quot; застройщика">
    <meta property="og:image" content="https://cdn.example/cover.jpg">`;
  const result = extractStructuredPropertyPage(html, "https://developer.example");
  assert.ok(result.candidates.some((item) => item.fieldKey === "page.title" && item.value === "ЖК Метрополь & квартиры"));
  assert.ok(result.candidates.some((item) => item.fieldKey === "page.description" && item.value === 'Планировки "от" застройщика'));
  assert.ok(result.candidates.some((item) => item.fieldKey === "media.image" && item.strategy === "OPEN_GRAPH"));
});

test("uses page title as a low-confidence fallback", () => {
  const result = extractStructuredPropertyPage("<title>Официальный сайт ЖК Метрополь</title>", "https://developer.example");
  assert.equal(result.pageTitle, "Официальный сайт ЖК Метрополь");
  assert.ok(result.candidates.some((item) => item.fieldKey === "page.title" && item.strategy === "HTML_TITLE" && item.confidence === 0.5));
});

test("keeps malformed JSON-LD visible in diagnostics and continues parsing", () => {
  const html = `
    <script type="application/ld+json">{bad json}</script>
    <meta property="og:title" content="ЖК Север">`;
  const result = extractStructuredPropertyPage(html, "https://developer.example");
  assert.equal(result.diagnostics.malformedJsonLdBlocks, 1);
  assert.ok(result.candidates.some((item) => item.value === "ЖК Север"));
});

test("deduplicates equivalent candidates without hiding different extraction strategies", () => {
  const html = `
    <title>ЖК Север</title>
    <meta property="og:title" content="ЖК Север">
    <meta name="twitter:title" content="ЖК Север">`;
  const result = extractStructuredPropertyPage(html, "https://developer.example");
  const titleCandidates = result.candidates.filter((item) => item.fieldKey === "page.title");
  assert.equal(titleCandidates.length, 3);
  assert.equal(result.diagnostics.duplicateCandidatesRemoved, 0);
});

test("uses canonical URL when available", () => {
  const result = extractStructuredPropertyPage(
    '<link rel="canonical" href="https://developer.example/projects/metropol">',
    "https://developer.example/?utm_source=test",
  );
  assert.equal(result.canonicalUrl, "https://developer.example/projects/metropol");
});

test("never marks extracted values as verified facts", () => {
  const result = extractStructuredPropertyPage(
    '<script type="application/ld+json">{"@type":"Apartment","name":"Квартира 42"}</script>',
    "https://developer.example/lot/42",
  );
  assert.ok(result.candidates.length > 0);
  assert.ok(result.candidates.every((item) => item.confidence >= 0 && item.confidence <= 1));
  assert.ok(result.candidates.every((item) => !("verified" in item)));
});
