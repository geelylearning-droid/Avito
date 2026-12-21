import test from "node:test";
import assert from "node:assert/strict";
import { extractStructuredPropertyPage } from "../src/integrations/property-collector/structured-page-extractor.js";
import { isClearlyComplexScopedPage, resolveComplexSeedIdentity } from "../src/application/property/resolve-complex-seed.js";

const url = "https://developer.example/projects/river-park";
const complexMarkup = `<!doctype html><html><head><title>River Park</title></head><body><script type="application/ld+json">
{"@context":"https://schema.org","@type":"ApartmentComplex","name":"ЖК Речной парк","address":{"@type":"PostalAddress","addressLocality":"Воронеж"},"developer":{"@type":"Organization","name":"Застройщик"}}
</script></body></html>`;

test("resolves identity only from one complex-typed structured entity", () => {
  const extraction = extractStructuredPropertyPage(complexMarkup, url);
  const result = resolveComplexSeedIdentity(extraction, url);
  assert.equal(result.status, "RESOLVED");
  if (result.status !== "RESOLVED") return;
  assert.equal(result.identity.name, "ЖК Речной парк");
  assert.equal(result.identity.city, "Воронеж");
  assert.equal(result.identity.developer, "Застройщик");
});

test("does not resolve identity from page title or untyped metadata", () => {
  const extraction = extractStructuredPropertyPage(
    '<html><head><title>ЖК Речной парк — Воронеж</title><meta name="description" content="Жилой комплекс"></head></html>',
    url,
  );
  assert.equal(resolveComplexSeedIdentity(extraction, url).status, "UNRESOLVED");
});

test("does not resolve identity when multiple complex names are present", () => {
  const extraction = extractStructuredPropertyPage(`<script type="application/ld+json">
  [{"@type":"ApartmentComplex","name":"ЖК Северный","address":{"addressLocality":"Воронеж"}},
   {"@type":"ApartmentComplex","name":"ЖК Южный","address":{"addressLocality":"Воронеж"}}]
  </script>`, url);
  assert.equal(resolveComplexSeedIdentity(extraction, url).status, "UNRESOLVED");
});

test("assigns discovered page to complex only without building or lot entities", () => {
  const safe = extractStructuredPropertyPage(complexMarkup, url);
  assert.equal(isClearlyComplexScopedPage(safe), true);
  assert.equal(isClearlyComplexScopedPage(safe, { name: "ЖК Речной парк", city: "Воронеж" }), true);
  assert.equal(isClearlyComplexScopedPage(safe, { name: "ЖК Северный парк", city: "Воронеж" }), false);
  assert.equal(isClearlyComplexScopedPage(safe, { name: "ЖК Речной парк", city: "Москва" }), false);
  const mixed = extractStructuredPropertyPage(`<script type="application/ld+json">
  [{"@type":"ApartmentComplex","name":"ЖК Речной парк"},
   {"@type":"Apartment","name":"Квартира 12"}]
  </script>`, url);
  assert.equal(isClearlyComplexScopedPage(mixed), false);
  const recommendationCarousel = extractStructuredPropertyPage(`<script type="application/ld+json">
  [{"@type":"ApartmentComplex","name":"ЖК Речной парк","address":{"addressLocality":"Воронеж"}},
   {"@type":"ApartmentComplex","name":"ЖК Южный парк","address":{"addressLocality":"Воронеж"}}]
  </script>`, url);
  assert.equal(isClearlyComplexScopedPage(recommendationCarousel, { name: "ЖК Речной парк", city: "Воронеж" }), false);
  assert.equal(isClearlyComplexScopedPage(extractStructuredPropertyPage("<html><title>О проекте</title></html>", url)), false);
});

test("does not mistake administrative region for a city", () => {
  const extraction = extractStructuredPropertyPage(`<script type="application/ld+json">
  {"@type":"ApartmentComplex","name":"ЖК Северный","address":{"addressRegion":"Воронежская область"}}
  </script>`, url);
  assert.equal(resolveComplexSeedIdentity(extraction, url).status, "UNRESOLVED");
});

test("generic Place is not enough to resolve a residential complex", () => {
  const extraction = extractStructuredPropertyPage(`<script type="application/ld+json">
  {"@type":"Place","name":"Речной парк","address":{"addressLocality":"Воронеж"}}
  </script>`, url);
  assert.equal(resolveComplexSeedIdentity(extraction, url).status, "UNRESOLVED");
});


test("captures visible project copy as research context without treating it as passport facts", () => {
  const extraction = extractStructuredPropertyPage(
    `<html><body><nav><p>Общий пункт навигации который не должен попасть в контекст страницы.</p></nav>
    <main><h1>Жилой квартал у набережной</h1><h2>Благоустроенная территория</h2>
    <p>Закрытый двор без машин, прогулочные аллеи и детские площадки для жителей комплекса.</p>
    <ul><li>Школа и детский сад находятся рядом с жилым кварталом.<ul><li>Детская площадка расположена во внутреннем дворе комплекса.</li></ul></li></ul></main>
    <aside><p>Описание другого жилого комплекса из блока рекомендаций на сайте.</p></aside><div hidden><p>Скрытый контент который не должен попадать в результат.</p></div><div style="display:none"><p>Ещё один скрытый текст который не должен попасть в результат.</p></div><footer><p>Общий текст подвала сайта, не относящийся к странице.</p></footer></body></html>`, url,
  );
  assert.deepEqual(extraction.visibleTextBlocks.map(block => block.kind), ["H1", "H2", "PARAGRAPH", "LIST_ITEM", "LIST_ITEM"]);
  assert.ok(extraction.visibleTextBlocks.some(block => block.text.includes("Закрытый двор")));
  assert.ok(extraction.visibleTextBlocks.some(block => block.text.includes("Детская площадка")));
  assert.ok(extraction.visibleTextBlocks.every(block => !block.text.includes("навигации") && !block.text.includes("подвала") && !block.text.includes("рекомендаций") && !block.text.includes("Скрытый контент") && !block.text.includes("скрытый текст")));
  assert.equal(extraction.candidates.some(candidate => candidate.fieldKey === "page.visible_text"), false);
  assert.equal(resolveComplexSeedIdentity(extraction, url).status, "UNRESOLVED", "visible copy alone must never resolve ЖК identity");
});
