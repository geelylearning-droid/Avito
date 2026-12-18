import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import testCase from "node:test";

interface DemoProperty {
  source_record_id: string;
  demo_only: boolean;
  publication_allowed: boolean;
  fact_status: string;
  verified_property_id: string | null;
  verified_passport_id: string | null;
  fact_register: Array<{ status: string; source: string }>;
}
interface DemoComplex {
  demo_only: boolean;
  publication_allowed: boolean;
  sources: unknown[];
}
testCase("demo catalog remains isolated from production publication and identity", async () => {
  const raw = await readFile(new URL("../docs/demo/demo_catalog_20.json", import.meta.url), "utf8");
  const catalog = JSON.parse(raw) as {
    dataset_id: string;
    source_namespace: string;
    demo_only: boolean;
    publication_allowed: boolean;
    properties: DemoProperty[];
    complexes: DemoComplex[];
  };

  assert.equal(catalog.dataset_id, "content-studio-demo-catalog-20-v1");
  assert.equal(catalog.source_namespace, "demo_content_studio_v1");
  assert.equal(catalog.demo_only, true);
  assert.equal(catalog.publication_allowed, false);
  assert.equal(catalog.properties.length, 20);
  assert.equal(catalog.complexes.length, 3);

  for (const property of catalog.properties) {
    assert.equal(property.demo_only, true, property.source_record_id);
    assert.equal(property.publication_allowed, false, property.source_record_id);
    assert.equal(property.fact_status, "DEMO_ONLY_NOT_VERIFIED", property.source_record_id);
    assert.equal(property.verified_property_id, null, property.source_record_id);
    assert.equal(property.verified_passport_id, null, property.source_record_id);
    assert.ok(property.fact_register.length > 0, property.source_record_id);
    for (const fact of property.fact_register) {
      assert.equal(fact.status, "DEMO_ONLY_NOT_VERIFIED", property.source_record_id);
      assert.equal(fact.source, "SYNTHETIC_GENERATED", property.source_record_id);
    }
  }

  for (const complex of catalog.complexes) {
    assert.equal(complex.demo_only, true);
    assert.equal(complex.publication_allowed, false);
    assert.deepEqual(complex.sources, []);
  }
});
