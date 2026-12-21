import assert from "node:assert/strict";
import test from "node:test";
import { extractStructuredPropertyPage } from "../src/integrations/property-collector/structured-page-extractor.js";
import { mapPassportFactKey } from "../src/integrations/property-collector/passport-candidate-adapter.js";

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


test("extracts only explicit JSON-LD complex-to-building-to-lot relationships", () => {
  const html = `<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      { "@id": "#complex", "@type": "ApartmentComplex", name: "ЖК Речной парк", containsPlace: { "@id": "#building" } },
      { "@id": "#building", "@type": "ApartmentBuilding", name: "Корпус 2", containsPlace: { "@id": "#lot" } },
      { "@id": "#lot", "@type": "Apartment", name: "Квартира 42", numberOfRooms: 2 },
      { "@id": "#unlinked", "@type": "ApartmentBuilding", name: "Корпус 9" }
    ]
  })}</script>`;
  const result = extractStructuredPropertyPage(html, "https://developer.example/river-park");
  assert.deepEqual(result.subjectEntities.map(entity => [entity.id, entity.scope, entity.name]), [
    ["https://developer.example/river-park#complex", "COMPLEX", "ЖК Речной парк"],
    ["https://developer.example/river-park#building", "BUILDING", "Корпус 2"],
    ["https://developer.example/river-park#lot", "LOT", "Квартира 42"],
    ["https://developer.example/river-park#unlinked", "BUILDING", "Корпус 9"],
  ]);
  assert.deepEqual(result.subjectRelations.map(relation => [relation.parentEntityId, relation.childEntityId]), [
    ["https://developer.example/river-park#complex", "https://developer.example/river-park#building"],
    ["https://developer.example/river-park#building", "https://developer.example/river-park#lot"],
  ]);
  assert.ok(result.subjectRelations.every(relation => relation.locator.includes("application/ld+json")));
});

test("does not create hierarchy from untyped, invalid, or cross-level JSON-LD links", () => {
  const html = `<script type="application/ld+json">${JSON.stringify({
    "@graph": [
      { "@id": "#complex", "@type": "ApartmentComplex", name: "ЖК Север", hasPart: { "@id": "#lot" } },
      { "@id": "#lot", "@type": "Apartment", name: "Квартира 12" },
      { "@id": "#building", "@type": "ApartmentBuilding", name: "Корпус 1", containsPlace: { "@id": "#unknown" } },
      { "@id": "#unknown", name: "Неизвестный объект" }
    ]
  })}</script>`;
  const result = extractStructuredPropertyPage(html, "https://developer.example/north");
  assert.equal(result.subjectRelations.length, 0);
  assert.ok(result.subjectEntities.some(entity => entity.id === "https://developer.example/north#complex"));
  assert.ok(result.subjectEntities.some(entity => entity.id === "https://developer.example/north#building"));
});

test("resolves relative JSON-LD and Microdata IDs against each source page URL", () => {
  const jsonLd = '<script type="application/ld+json">' + JSON.stringify({
    "@type": "ApartmentBuilding",
    "@id": "#building-2",
    name: "Корпус 2",
  }) + '</script>';
  const jsonSeed = extractStructuredPropertyPage(jsonLd, "https://developer.example/river-park");
  const jsonChild = extractStructuredPropertyPage(jsonLd, "https://developer.example/river-park/building-2");
  assert.notEqual(jsonSeed.subjectEntities[0]?.id, jsonChild.subjectEntities[0]?.id);

  const microdata = '<div itemscope itemtype="https://schema.org/ApartmentBuilding" itemid="#building-2">' +
    '<span itemprop="name">Корпус 2</span></div>';
  const microSeed = extractStructuredPropertyPage(microdata, "https://developer.example/river-park");
  const microChild = extractStructuredPropertyPage(microdata, "https://developer.example/river-park/building-2");
  assert.notEqual(microSeed.subjectEntities[0]?.id, microChild.subjectEntities[0]?.id);
});

test("quarantines conflicting JSON-LD identities and removes their hierarchy edges", () => {
  const html = '<script type="application/ld+json">' + JSON.stringify({
    "@graph": [
      { "@id": "#complex", "@type": "ApartmentComplex", name: "ЖК Север", containsPlace: { "@id": "#building" } },
      { "@id": "#building", "@type": "ApartmentBuilding", name: "Корпус 2" },
      { "@id": "#building", "@type": "ApartmentBuilding", name: "Корпус 9" },
    ],
  }) + '</script>';
  const result = extractStructuredPropertyPage(html, "https://developer.example/north");
  assert.equal(result.subjectEntities.some(entity => entity.id.endsWith("#building")), false);
  assert.equal(result.subjectRelations.length, 0);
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


test("extracts only explicitly labelled complex identity and developer fields from visible text", () => {
  const result = extractStructuredPropertyPage(`
    <main>
      <h1>ЖК «Речной парк»</h1>
      <p>Адрес ЖК: г. Воронеж, ул. Набережная, 10</p>
      <p>Застройщик: ООО «СЗ Речной парк»</p>
      <p>Закрытый двор и прогулочные аллеи предусмотрены проектом.</p>
    </main>`,
    "https://developer.example/projects/river-park",
  );

  const visible = result.candidates.filter((candidate) => candidate.strategy === "VISIBLE_TEXT");
  assert.ok(visible.some((candidate) => candidate.fieldKey === "property.name" &&
    candidate.value === "ЖК Речной парк" && candidate.locator === "h1[0]" &&
    candidate.subjectHint === "COMPLEX" && candidate.confidence < 0.7));
  assert.equal(visible.find((candidate) => candidate.fieldKey === "property.name")?.sourceExcerpt, "ЖК «Речной парк»");
  assert.ok(visible.some((candidate) => candidate.fieldKey === "property.city" && candidate.value === "Воронеж"));
  assert.ok(visible.some((candidate) => candidate.fieldKey === "property.street" && candidate.value === "ул. Набережная, 10"));
  assert.ok(visible.some((candidate) => candidate.fieldKey === "property.developer" && candidate.value === "ООО «СЗ Речной парк»"));
  assert.equal(visible.some((candidate) => candidate.fieldKey === "property.description"), false);
});


test("extracts explicitly labelled building floor count without assigning it to the complex", () => {
  const result = extractStructuredPropertyPage(
    "<main><h1>Корпус 2</h1><p>Этажность корпуса: 25 этажей</p></main>",
    "https://developer.example/projects/river-park/building-2",
  );
  const floors = result.candidates.find((candidate) => candidate.fieldKey === "property.floors_total");
  assert.ok(floors);
  assert.equal(floors.value, "25");
  assert.equal(floors.subjectHint, "BUILDING");
  assert.equal(floors.sourceExcerpt, "Этажность корпуса: 25 этажей");
  assert.equal(mapPassportFactKey(floors.fieldKey, "BUILDING"), "building.floors_total");
  assert.throws(() => mapPassportFactKey(floors.fieldKey, "COMPLEX"), /cannot be assigned/);
});

test("keeps building commissioning and key handover as separate labelled facts", () => {
  const result = extractStructuredPropertyPage(
    "<main><p>Ввод корпуса в эксплуатацию: IV квартал 2027</p><p>Передача ключей: II квартал 2028</p><p>Срок сдачи корпуса: III квартал 2027</p></main>",
    "https://developer.example/projects/river-park/building-2",
  );
  const commissioning = result.candidates.find((candidate) => candidate.fieldKey === "property.commissioning");
  const handover = result.candidates.find((candidate) => candidate.fieldKey === "property.handover");
  assert.ok(commissioning);
  assert.ok(handover);
  assert.equal(commissioning.value, "IV квартал 2027");
  assert.equal(handover.value, "II квартал 2028");
  assert.equal(commissioning.subjectHint, "BUILDING");
  assert.equal(handover.subjectHint, "BUILDING");
  assert.equal(mapPassportFactKey(commissioning.fieldKey, "BUILDING"), "building.commissioning");
  assert.equal(mapPassportFactKey(handover.fieldKey, "BUILDING"), "building.handover");
  assert.equal(result.candidates.some((candidate) => candidate.value === "III квартал 2027"), false);
});


test("extracts explicitly labelled facts from two-cell developer tables with row provenance", () => {
  const result = extractStructuredPropertyPage(`
    <main>
      <table>
        <tr><th>Этажность корпуса</th><td>25 этажей</td></tr>
        <tr><td>Передача ключей</td><td>IV квартал 2028</td></tr>
        <tr><td>Площадь квартиры</td><td>48 м²</td><td>Подтверждено</td></tr>
      </table>
    </main>`,
    "https://developer.example/projects/river-park/building-2",
  );
  const floors = result.candidates.find((candidate) => candidate.fieldKey === "property.floors_total");
  const handover = result.candidates.find((candidate) => candidate.fieldKey === "property.handover");
  assert.ok(floors);
  assert.ok(handover);
  assert.equal(floors.value, "25");
  assert.equal(floors.subjectHint, "BUILDING");
  assert.equal(floors.locator, "tr[0]");
  assert.equal(floors.sourceExcerpt, "Этажность корпуса: 25 этажей");
  assert.equal(mapPassportFactKey(floors.fieldKey, "BUILDING"), "building.floors_total");
  assert.equal(handover.value, "IV квартал 2028");
  assert.equal(handover.subjectHint, "BUILDING");
  assert.equal(handover.locator, "tr[1]");
  assert.equal(handover.sourceExcerpt, "Передача ключей: IV квартал 2028");
  assert.equal(result.candidates.some((candidate) => candidate.fieldKey === "property.area"), false);
});


test("extracts explicitly labelled building facts from definition lists with source provenance", () => {
  const result = extractStructuredPropertyPage(`
    <main>
      <dl>
        <dt>Этажность корпуса</dt><dd>25 этажей</dd>
        <dt>Передача ключей</dt><dd>IV квартал 2028</dd>
        <dt>Срок сдачи</dt><dd>III квартал 2027</dd>
      </dl>
    </main>`,
    "https://developer.example/projects/river-park/building-2",
  );
  const floors = result.candidates.find((candidate) => candidate.fieldKey === "property.floors_total");
  const handover = result.candidates.find((candidate) => candidate.fieldKey === "property.handover");
  assert.ok(floors);
  assert.ok(handover);
  assert.equal(floors.value, "25");
  assert.equal(floors.subjectHint, "BUILDING");
  assert.equal(floors.locator, "dl[0]/dt[0]+dd[1]");
  assert.equal(floors.sourceExcerpt, "Этажность корпуса: 25 этажей");
  assert.equal(handover.value, "IV квартал 2028");
  assert.equal(handover.subjectHint, "BUILDING");
  assert.equal(handover.locator, "dl[0]/dt[2]+dd[3]");
  assert.equal(handover.sourceExcerpt, "Передача ключей: IV квартал 2028");
  assert.equal(result.candidates.some((candidate) => candidate.value === "III квартал 2027"), false);
});

test("extracts labelled building facts from definition-list pairs wrapped in div elements", () => {
  const result = extractStructuredPropertyPage(
    "<main><dl><div><dt>Этажность корпуса</dt><dd>25 этажей</dd></div><div><dt>Передача ключей</dt><dd>IV квартал 2028</dd></div></dl></main>",
    "https://developer.example/projects/river-park/building-2",
  );
  const floors = result.candidates.find((candidate) => candidate.fieldKey === "property.floors_total");
  const handover = result.candidates.find((candidate) => candidate.fieldKey === "property.handover");
  assert.ok(floors);
  assert.ok(handover);
  assert.equal(floors.value, "25");
  assert.equal(floors.subjectHint, "BUILDING");
  assert.equal(floors.locator, "dl[0]/dt[0]+dd[1]");
  assert.equal(floors.sourceExcerpt, "Этажность корпуса: 25 этажей");
  assert.equal(handover.value, "IV квартал 2028");
  assert.equal(handover.subjectHint, "BUILDING");
  assert.equal(handover.locator, "dl[0]/dt[2]+dd[3]");
  assert.equal(handover.sourceExcerpt, "Передача ключей: IV квартал 2028");
});
test("ignores hidden definition-list wrappers and entries", () => {
  const result = extractStructuredPropertyPage(
    "<main><dl><div style=\"display:none\"><dt>Этажность корпуса</dt><dd>99 этажей</dd></div><dt>Этажность корпуса</dt><dd hidden>88 этажей</dd><dt>Передача ключей</dt><dd>IV квартал 2028</dd></dl></main>",
    "https://developer.example/projects/river-park/building-2",
  );
  assert.equal(result.candidates.some((candidate) => candidate.fieldKey === "property.floors_total"), false);
  const handover = result.candidates.find((candidate) => candidate.fieldKey === "property.handover");
  assert.ok(handover);
  assert.equal(handover.value, "IV квартал 2028");
});
test("skips ambiguous definition-list terms with multiple definitions", () => {
  const result = extractStructuredPropertyPage(`
    <dl>
      <dt>Этажность корпуса</dt>
      <dd>25 этажей</dd><dd>До 27 этажей в отдельных секциях</dd>
    </dl>`,
    "https://developer.example/projects/river-park/building-2",
  );
  assert.equal(result.candidates.some((candidate) => candidate.fieldKey === "property.floors_total"), false);
});


test("retains short labelled list items so strict building recognizers can extract them", () => {
  const result = extractStructuredPropertyPage(
    "<main><ul><li>Этажность: 25</li><li>Передача ключей: IV квартал 2028</li></ul></main>",
    "https://developer.example/projects/river-park/building-2",
  );
  const floors = result.candidates.find((candidate) => candidate.fieldKey === "property.floors_total");
  const handover = result.candidates.find((candidate) => candidate.fieldKey === "property.handover");
  assert.ok(floors);
  assert.ok(handover);
  assert.equal(floors.value, "25");
  assert.equal(floors.subjectHint, "BUILDING");
  assert.equal(floors.sourceExcerpt, "Этажность: 25");
  assert.equal(handover.value, "IV квартал 2028");
  assert.equal(handover.subjectHint, "BUILDING");
  assert.equal(result.visibleTextBlocks.some((block) => block.kind === "LIST_ITEM" && block.text === "Этажность: 25"), true);
});
