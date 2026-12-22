import test from "node:test";
import assert from "node:assert/strict";
import { extractStructuredPropertyPage } from "../src/integrations/property-collector/structured-page-extractor.js";
import { isClearlyComplexScopedPage, isWithinComplexSeedPath, resolveComplexSeedIdentity } from "../src/application/property/resolve-complex-seed.js";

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


test("resolves a residential complex from scoped schema.org microdata", () => {
  const extraction = extractStructuredPropertyPage(`
    <div itemscope itemtype="https://schema.org/ApartmentComplex">
      <h1 itemprop="name">ЖК Речной парк</h1>
      <p itemprop="description">Современный жилой квартал рядом с набережной.</p>
      <div itemprop="address" itemscope itemtype="https://schema.org/PostalAddress">
        <span itemprop="addressLocality">Воронеж</span>
        <span itemprop="streetAddress">улица Набережная, 10</span>
      </div>
      <div itemprop="developer" itemscope itemtype="https://schema.org/Organization">
        <span itemprop="name">Застройщик Речной</span>
      </div>
    </div>`, url,
  );
  const result = resolveComplexSeedIdentity(extraction, url);
  assert.equal(result.status, "RESOLVED");
  if (result.status !== "RESOLVED") return;
  assert.equal(result.identity.name, "ЖК Речной парк");
  assert.equal(result.identity.city, "Воронеж");
  assert.equal(result.identity.developer, "Застройщик Речной");
  assert.ok(extraction.candidates.some(candidate => candidate.strategy === "MICRODATA" && candidate.fieldKey === "property.street"));
  assert.equal(isClearlyComplexScopedPage(extraction, { name: "ЖК Речной парк", city: "Воронеж" }), true);
});

test("quarantines microdata pages containing a narrower apartment subject", () => {
  const extraction = extractStructuredPropertyPage(`
    <div itemscope itemtype="https://schema.org/ApartmentComplex">
      <span itemprop="name">ЖК Речной парк</span>
      <div itemprop="address" itemscope itemtype="https://schema.org/PostalAddress">
        <span itemprop="addressLocality">Воронеж</span>
      </div>
      <div itemscope itemtype="https://schema.org/Apartment">
        <span itemprop="name">Квартира 12</span>
        <meta itemprop="numberOfRooms" content="2">
      </div>
    </div>`, url,
  );
  assert.equal(isClearlyComplexScopedPage(extraction, { name: "ЖК Речной парк", city: "Воронеж" }), false);
  assert.ok(extraction.candidates.some(candidate => candidate.subjectHint === "LOT" && candidate.value === "Квартира 12"));
});

test("generic Place microdata cannot resolve a residential complex", () => {
  const extraction = extractStructuredPropertyPage(`
    <div itemscope itemtype="https://schema.org/Place">
      <span itemprop="name">Речной парк</span>
      <span itemprop="addressLocality">Воронеж</span>
    </div>`, url,
  );
  assert.equal(resolveComplexSeedIdentity(extraction, url).status, "UNRESOLVED");
});


test("does not resolve duplicate identical microdata complex scopes", () => {
  const extraction = extractStructuredPropertyPage(`
    <div itemscope itemtype="https://schema.org/ApartmentComplex">
      <span itemprop="name">ЖК Речной парк</span>
      <span itemprop="addressLocality">Воронеж</span>
    </div>
    <div itemscope itemtype="https://schema.org/ApartmentComplex">
      <span itemprop="name">ЖК Речной парк</span>
      <span itemprop="addressLocality">Воронеж</span>
    </div>`, url,
  );
  assert.equal(resolveComplexSeedIdentity(extraction, url).status, "UNRESOLVED");
});


test("does not resolve structured items with conflicting complex and lot types", () => {
  const jsonLd = extractStructuredPropertyPage(`<script type="application/ld+json">
    {"@type":["ApartmentComplex","Apartment"],"name":"ЖК Речной парк","address":{"addressLocality":"Воронеж"}}
  </script>`, url);
  assert.equal(resolveComplexSeedIdentity(jsonLd, url).status, "UNRESOLVED");

  const microdata = extractStructuredPropertyPage(`
    <div itemscope itemtype="https://schema.org/ApartmentComplex https://schema.org/Apartment">
      <span itemprop="name">ЖК Речной парк</span>
      <span itemprop="addressLocality">Воронеж</span>
    </div>`, url,
  );
  assert.equal(resolveComplexSeedIdentity(microdata, url).status, "UNRESOLVED");
});


test("resolves identity from matching project title and explicit address metadata when schema.org is absent", () => {
  const html = `<html><head>
    <title>ЖК "ОБЛАКА" – Официальный сайт застройщика [г. Воронеж, ул. 45 Стрелковой Дивизии 257]</title>
    <meta name="description" content="Жилой комплекс &quot;ОБЛАКА&quot; – продажа квартир от застройщика (г. Воронеж, ул. 45 Стрелковой Дивизии 257)" />
  </head><body><main><div class="t-text">Квартиры с панорамными балконами и функциональными планировками.</div></main></body></html>`;
  const extraction = extractStructuredPropertyPage(html, "https://semya.example/oblaka");
  const result = resolveComplexSeedIdentity(extraction, "https://semya.example/oblaka");
  assert.equal(result.status, "RESOLVED");
  if (result.status !== "RESOLVED") return;
  assert.equal(result.identity.name, "ЖК ОБЛАКА");
  assert.equal(result.identity.city, "Воронеж");
  assert.ok(extraction.candidates.some(candidate =>
    candidate.fieldKey === "property.name" && candidate.strategy === "HTML_TITLE" &&
    candidate.subjectHint === "COMPLEX" && candidate.confidence === 0.62));
  assert.ok(extraction.candidates.some(candidate =>
    candidate.fieldKey === "property.city" && (candidate.strategy === "META" || candidate.strategy === "HTML_TITLE") &&
    candidate.subjectHint === "COMPLEX" && candidate.confidence === 0.6));
  assert.equal(isClearlyComplexScopedPage(extraction, result.identity), true);
  assert.ok(extraction.candidates.some(candidate => candidate.fieldKey === "property.description" && candidate.subjectHint === "COMPLEX" && candidate.confidence <= 0.6));
  assert.ok(extraction.candidates.some(candidate => candidate.fieldKey === "property.street" && candidate.value.includes("45 Стрелковой Дивизии")));
});

test("does not resolve metadata identity when title and description disagree on project or address", () => {
  const extraction = extractStructuredPropertyPage(`<html><head>
    <title>ЖК "Облака" – г. Воронеж, ул. Ленина</title>
    <meta name="description" content="Жилой комплекс &quot;Северный&quot; – г. Воронеж, ул. Плехановская" />
  </head></html>`, url);
  assert.equal(resolveComplexSeedIdentity(extraction, url).status, "UNRESOLVED");
});

test("captures leaf builder DIV copy while excluding button and navigation DIVs", () => {
  const extraction = extractStructuredPropertyPage(`<html><body>
    <nav><div class="t-text">Навигационный текст который не должен попасть в контекст страницы.</div></nav>
    <main>
      <div class="t-text">Внутренний двор разделен на четыре тематические зоны для отдыха и прогулок жителей комплекса.</div>
      <div class="t-btn">Кнопка выбора квартиры не является описанием проекта.</div>
      <div><span>Панорамные балконы и высокие потолки предусмотрены в квартирах жилого комплекса.</span></div>
    </main>
    <footer><div>Общий текст подвала сайта, не относящийся к странице.</div></footer>
  </body></html>`, url);
  assert.ok(extraction.visibleTextBlocks.some(block => block.text.includes("Внутренний двор")));
  assert.ok(extraction.visibleTextBlocks.some(block => block.text.includes("Панорамные балконы")));
  assert.ok(extraction.visibleTextBlocks.every(block => !block.text.includes("Навигационный текст") && !block.text.includes("Кнопка выбора") && !block.text.includes("подвала сайта")));
  assert.equal(extraction.candidates.some(candidate => candidate.fieldKey === "page.visible_text"), false);
});

test("assigns content-bearing child pages only within the exact supplied project path", () => {
  const pageUrl = "https://developer.example/projects/river-park/infrastructure";
  const extraction = extractStructuredPropertyPage(`<html><head>
    <meta name="description" content="Информация об инфраструктуре проекта и ближайших объектах." />
  </head><body><main><div>Информация об инфраструктуре проекта и ближайших объектах.</div></main></body></html>`, pageUrl);
  const expected = { name: "ЖК Речной парк", city: "Воронеж" };

  assert.equal(isWithinComplexSeedPath("https://developer.example/projects/river-park", pageUrl), true);
  assert.equal(isClearlyComplexScopedPage(extraction, expected), false);
  assert.equal(isClearlyComplexScopedPage(extraction, expected, {
    seedUrl: "https://developer.example/projects/river-park",
    pageUrl,
  }), true);
  assert.equal(isWithinComplexSeedPath("https://developer.example/projects/river-park", "https://developer.example/projects/river-park-2"), false);
  assert.equal(isWithinComplexSeedPath("https://developer.example/projects/river-park", "https://other.example/projects/river-park/infrastructure"), false);
  assert.equal(isWithinComplexSeedPath("https://developer.example/", "https://developer.example/projects/river-park"), false);

  const lotPage = extractStructuredPropertyPage(`<script type="application/ld+json">
    {"@type":"Apartment","name":"Квартира 12"}
  </script><main><p>Описание квартиры и ее планировки.</p></main>`, pageUrl);
  assert.equal(isClearlyComplexScopedPage(lotPage, expected, {
    seedUrl: "https://developer.example/projects/river-park",
    pageUrl,
  }), false);
});

test("quarantines a child URL when its metadata names a different ЖК", () => {
  const pageUrl = "https://developer.example/projects/river-park/about";
  const extraction = extractStructuredPropertyPage(`<html><head>
    <title>ЖК "Северный" – г. Воронеж, ул. Плехановская</title>
    <meta name="description" content="Жилой комплекс &quot;Северный&quot; – г. Воронеж, ул. Плехановская" />
  </head><body><main><p>Описание другого жилого комплекса в Воронеже.</p></main></body></html>`, pageUrl);
  assert.equal(isClearlyComplexScopedPage(extraction, { name: "ЖК Речной парк", city: "Воронеж" }, {
    seedUrl: "https://developer.example/projects/river-park",
    pageUrl,
  }), false);
});

test("resolves a project when metadata names it and visible page text supplies its explicit address", () => {
  const html = `<html><head>
    <title>Купить квартиру в новостройке Эклипс без посредников | Застройщик ГК Развитие</title>
    <meta property="og:description" content="Продажа квартир в новостройке Эклипс на сайте застройщика. Минимальные цены на недвижимость в Воронеже." />
  </head><body><main>
    <div>г. Воронеж, Центральный р-н</div>
    <div>Воронежская область, г. Воронеж, наб. Массалитинова, д. 1/1 Смотреть на карте</div>
    <div>Дом на набережной «Эклипс» – жилой дом бизнес-класса в историческом районе.</div>
  </main></body></html>`;
  const extraction = extractStructuredPropertyPage(html, "https://rzv.example/objects/eklips/");
  const result = resolveComplexSeedIdentity(extraction, "https://rzv.example/objects/eklips/");
  assert.equal(result.status, "RESOLVED");
  if (result.status !== "RESOLVED") return;
  assert.equal(result.identity.name, "ЖК Эклипс");
  assert.equal(result.identity.city, "Воронеж");
  assert.ok(extraction.candidates.some(candidate => candidate.fieldKey === "property.street" && candidate.strategy === "VISIBLE_TEXT" && candidate.value === "наб. Массалитинова, д. 1/1"));
  assert.ok(extraction.candidates.some(candidate => candidate.fieldKey === "property.description" && candidate.subjectHint === "COMPLEX"));
});

test("resolves numeric ЖК names with explicit city and street metadata", () => {
  const html = `<html><head>
    <title>ЖК "48" Воронеж – официальный сайт застройщика. Проспект Труда 48</title>
    <meta name="description" content="Купить новостройку от застройщика в ЖК 48 на Проспекте труда 48 в Воронеже." />
  </head><body><main><div>Воронеж, Проспект Труда 48</div>
    <div>ЖК 48 расположен в Центральном районе города.</div></main></body></html>`;
  const extraction = extractStructuredPropertyPage(html, "https://semya.example/dom-48");
  const result = resolveComplexSeedIdentity(extraction, "https://semya.example/dom-48");
  assert.equal(result.status, "RESOLVED");
  if (result.status !== "RESOLVED") return;
  assert.equal(result.identity.name, "ЖК 48");
  assert.equal(result.identity.city, "Воронеж");
  assert.ok(extraction.candidates.some(candidate => candidate.fieldKey === "property.street" && candidate.value === "Проспект Труда 48"));
});

test("accepts construction-progress child pages but quarantines apartment-selection pages", () => {
  const seedUrl = "https://developer.example/projects/river-park";
  const progressUrl = `${seedUrl}/hod-stroitelstva`;
  const progress = extractStructuredPropertyPage(`<html><head><title>Ход строительства</title></head><body><main><h1>Ход строительства</h1></main></body></html>`, progressUrl);
  assert.equal(isClearlyComplexScopedPage(progress, { name: "ЖК Речной парк", city: "Воронеж" }, { seedUrl, pageUrl: progressUrl }), true);

  const selectionUrl = `${seedUrl}/plan-2-19-all`;
  const selection = extractStructuredPropertyPage(`<html><head><title>Выбор квартиры</title></head><body><main><h1>Выбор квартиры в ЖК Речной парк</h1></main></body></html>`, selectionUrl);
  assert.equal(isClearlyComplexScopedPage(selection, { name: "ЖК Речной парк", city: "Воронеж" }, { seedUrl, pageUrl: selectionUrl }), false);
});


test("resolves identity from an explicit visible ЖК heading and labelled street address", () => {
  const extraction = extractStructuredPropertyPage(`
    <main>
      <h1>ЖК «Речной парк»</h1>
      <p>Адрес ЖК: г. Воронеж, ул. Набережная, 10</p>
      <p>Застройщик: ООО «СЗ Речной парк»</p>
    </main>`, url);
  const result = resolveComplexSeedIdentity(extraction, url);

  assert.equal(result.status, "RESOLVED");
  if (result.status !== "RESOLVED") return;
  assert.equal(result.identity.name, "ЖК Речной парк");
  assert.equal(result.identity.city, "Воронеж");
  assert.equal(result.identity.developer, "ООО «СЗ Речной парк»");
  assert.equal(isClearlyComplexScopedPage(extraction, { name: "ЖК Речной парк", city: "Воронеж" }), true);
});

