import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

export interface DemoProperty {
  source_record_id: string;
  demo_only: boolean;
  complex_source_id: string;
  complex_name: string;
  layout_type: string;
  rooms: number;
  area_total_m2: number;
  floor: number;
  floors_total: number;
  price_rub_amount: number;
  finish_type: string;
  layout_description: string;
  buyer_scenario: string;
  fact_status: string;
  publication_allowed: boolean;
  verified_property_id: string | null;
  verified_passport_id: string | null;
}
export interface DemoComplex {
  id: string;
  name: string;
  city: string;
  district: string;
  address: string;
  demo_only: boolean;
  publication_allowed: boolean;
}
interface DemoCatalog {
  dataset_id: string;
  source_namespace: string;
  demo_only: boolean;
  publication_allowed: boolean;
  complexes: DemoComplex[];
  properties: DemoProperty[];
}

export async function loadDemoCatalog(): Promise<DemoCatalog> {
  const raw = await readFile(resolve(process.cwd(), "docs/demo/demo_catalog_20.json"), "utf8");
  const catalog = JSON.parse(raw) as DemoCatalog;
  if (catalog.dataset_id !== "content-studio-demo-catalog-20-v1" ||
      catalog.source_namespace !== "demo_content_studio_v1" ||
      catalog.demo_only !== true || catalog.publication_allowed !== false ||
      catalog.complexes.length !== 3 || catalog.properties.length !== 20) {
    throw new Error("Demo catalog failed its isolation contract.");
  }
  const complexIds = new Set(catalog.complexes.map(item => item.id));
  for (const property of catalog.properties) {
    if (property.demo_only !== true || property.fact_status !== "DEMO_ONLY_NOT_VERIFIED" ||
        property.publication_allowed !== false || property.verified_property_id !== null ||
        property.verified_passport_id !== null || !complexIds.has(property.complex_source_id)) {
      throw new Error("Demo catalog contains a record outside the synthetic-only contract.");
    }
  }
  if (catalog.complexes.some(item => item.demo_only !== true || item.publication_allowed !== false)) {
    throw new Error("Demo complex is not isolated from production publication.");
  }
  return catalog;
}

export function findDemoProperty(catalog: DemoCatalog, objectId: string): DemoProperty | undefined {
  return catalog.properties.find(item => item.source_record_id === objectId);
}

export function buildDemoCopywriterInput(property: DemoProperty, complex: DemoComplex) {
  return {
    allowedFacts: {
      propertyType: "Квартира",
      layoutType: property.layout_type,
      rooms: property.rooms,
      areaM2: property.area_total_m2,
      floor: property.floor,
      floorsTotal: property.floors_total,
      priceRubles: property.price_rub_amount,
      finish: property.finish_type,
      layout: property.layout_description,
      complex: complex.name,
      city: complex.city,
      district: complex.district,
    },
    audience: property.buyer_scenario,
    maxTitleLength: 50,
    requiredAngles: ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"] as const,
  };
}
