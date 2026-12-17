import test from "node:test";
import assert from "node:assert/strict";
import { buildDemoCopywriterInput, findDemoProperty, loadDemoCatalog } from "../src/application/demo/demo-catalog.js";

test("demo catalog is isolated, synthetic, and contains 20 properties across 3 complexes", async () => {
  const catalog = await loadDemoCatalog();
  assert.equal(catalog.demo_only, true);
  assert.equal(catalog.publication_allowed, false);
  assert.equal(catalog.properties.length, 20);
  assert.equal(catalog.complexes.length, 3);
  assert.ok(catalog.properties.every(item => item.fact_status === "DEMO_ONLY_NOT_VERIFIED"));
  assert.ok(catalog.properties.every(item => item.verified_property_id === null && item.verified_passport_id === null));
});

test("demo preview input is built only from the selected catalog record and its complex", async () => {
  const catalog = await loadDemoCatalog();
  const property = findDemoProperty(catalog, "DEMO-OBJ-001");
  assert.ok(property);
  const complex = catalog.complexes.find(item => item.id === property.complex_source_id);
  assert.ok(complex);
  const input = buildDemoCopywriterInput(property, complex);
  assert.equal(input.allowedFacts.areaM2, 26.4);
  assert.equal(input.allowedFacts.complex, "ЖК «Северный парк»");
  assert.equal(input.allowedFacts.city, "Тестоград");
  assert.equal(input.allowedFacts.priceRubles, 5200000);
  assert.deepEqual(input.requiredAngles, ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"]);
  assert.equal("propertyId" in input.allowedFacts, false);
  assert.equal("passportId" in input.allowedFacts, false);
});

test("demo catalog lookup does not accept a guessed production identifier", async () => {
  const catalog = await loadDemoCatalog();
  assert.equal(findDemoProperty(catalog, "00000000-0000-4000-8000-000000000001"), undefined);
});
