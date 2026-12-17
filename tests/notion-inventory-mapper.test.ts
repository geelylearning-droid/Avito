import assert from "node:assert/strict";
import test from "node:test";
import {
  mapNotionInventorySnapshots,
  toNotionPropertyIdentityReference,
  NOTION_COMPLEX_REQUIRED_TYPES,
  NOTION_PROPERTY_REQUIRED_TYPES,
} from "../src/infrastructure/notion/notion-inventory-mapper.js";
import type { NotionDataSourceSnapshot, NotionInventoryPage, NotionPropertySchemaEntry } from "../src/infrastructure/notion/notion-inventory-source.js";

const OBSERVED_AT = "2026-12-17T15:00:00.000Z";
const PROPERTY_PAGE_ID = "11111111-1111-4111-8111-111111111111";
const COMPLEX_PAGE_ID = "22222222-2222-4222-8222-222222222222";

function schemaFor(definition: Record<string, string>): NotionPropertySchemaEntry[] {
  return Object.entries(definition).map(([name, type], index) => ({
    id: `prop-${index + 1}`,
    name,
    type,
    ...(type === "select" ? { options: ["Подтверждён", "Сопоставлен", "Доступен", "Собственный", "Продажа", "Квартира", "Бизнес"] } : {}),
  }));
}

function rawValue(type: string, value: unknown): Record<string, unknown> {
  if (type === "title" || type === "rich_text") {
    return { type, [type]: value === undefined ? [] : [{ type: "text", text: { content: String(value) } }] };
  }
  if (type === "number") return { type, number: value ?? null };
  if (type === "select") return { type, select: value == null ? null : { name: String(value) } };
  if (type === "url") return { type, url: value ?? null };
  if (type === "date") return { type, date: value == null ? null : { start: String(value) } };
  if (type === "relation") return { type, relation: Array.isArray(value) ? value.map(id => ({ id })) : [], has_more: false };
  throw new Error(`Unsupported fixture type: ${type}`);
}

function page(
  id: string,
  schema: readonly NotionPropertySchemaEntry[],
  values: Record<string, unknown>,
): NotionInventoryPage {
  const properties: Record<string, unknown> = {};
  for (const entry of schema) {
    properties[entry.name] = {
      id: entry.id,
      ...rawValue(entry.type, values[entry.name]),
    };
  }
  return {
    pageId: id,
    lastEditedTime: "2026-12-17T14:00:00.000Z",
    url: `https://www.notion.so/${id.replace(/-/g, "")}`,
    properties,
  };
}

function snapshot(
  sourceKey: string,
  scopeKey: string,
  schema: readonly NotionPropertySchemaEntry[],
  pages: readonly NotionInventoryPage[],
): NotionDataSourceSnapshot {
  return {
    sourceKey,
    scopeKey,
    dataSourceId: `data-source-${sourceKey}`,
    schemaFingerprint: "fixture-fingerprint",
    schema,
    readStatus: "COMPLETE",
    consistencyStatus: "UNVERIFIED",
    startedAt: "2026-12-17T14:59:00.000Z",
    completedAt: OBSERVED_AT,
    pagesRead: 1,
    recordsSeen: pages.length,
    pages,
    warnings: [],
  };
}

function fixtures(options: {
  agencyId?: string;
  sourceNamespace?: string;
  complexRelation?: string[];
  sourceRevision?: string;
  includeLegacyDollarPrice?: boolean;
} = {}) {
  const propertySchema = schemaFor(NOTION_PROPERTY_REQUIRED_TYPES);
  const complexSchema = schemaFor(NOTION_COMPLEX_REQUIRED_TYPES);
  const propertyValues: Record<string, unknown> = {
    object_title: "Квартира на Ленина",
    source_namespace: options.sourceNamespace ?? "agency_inventory_v1",
    source_record_id: options.agencyId ?? "AGENCY-OBJ-1001",
    source_revision: options.sourceRevision,
    observed_at: "2026-12-17T13:00:00.000Z",
    complex: options.complexRelation ?? [COMPLEX_PAGE_ID],
    price_rub_amount: 12_500_000,
    rooms: 2,
    area_total_m2: 58.4,
    area_living_m2: 34.2,
    area_kitchen_m2: 10.1,
    review_status: "Подтверждён",
    identity_status: "Сопоставлен",
    property_status: "Доступен",
    agency_relationship: "Собственный",
    address: "ул. Ленина, 10",
    city: "Москва",
    district: "Центральный",
    building: "1",
    entrance: "2",
    floor: 4,
    floors_total: 12,
    photos_links: "https://example.test/photos",
    documents_links: "https://example.test/docs",
  };
  if (options.includeLegacyDollarPrice) {
    propertySchema.push({ id: "legacy-price", name: "price_rub", type: "number" });
    propertyValues.price_rub = 99;
  }
  const complexValues: Record<string, unknown> = {
    complex_name: "ЖК Тестовый",
    source_namespace: "developer_registry_v1",
    complex_source_id: "COMPLEX-77",
    review_status: "Подтверждён",
    city: "Москва",
    region: "Москва",
    address: "ул. Ленина",
    developer: "Тест Девелопмент",
    building_class: "Бизнес",
    construction_technology: "Монолит",
    floors: 20,
    ceiling_height_m: 2.9,
    handover_date: "2027-12-01",
    finishing: "Без отделки",
    territory: "Закрытая",
    parking: "Подземная",
    security: "Охрана",
    infrastructure: "Школа",
    transport: "Метро",
    official_website: "https://example.test",
    passport_source_links: "https://example.test/passport",
    last_verified_at: "2026-12-01",
  };
  return {
    propertySchema,
    complexSchema,
    propertySnapshot: snapshot("notion-properties", "all", propertySchema, [
      page(PROPERTY_PAGE_ID, propertySchema, propertyValues),
    ]),
    complexSnapshot: snapshot("notion-complexes", "all", complexSchema, [
      page(COMPLEX_PAGE_ID, complexSchema, complexValues),
    ]),
  };
}

test("mapper preserves technical page ID, agency business ID and canonical gates separately", () => {
  const input = fixtures({ includeLegacyDollarPrice: true });
  const result = mapNotionInventorySnapshots({
    propertySnapshot: input.propertySnapshot,
    complexSnapshot: input.complexSnapshot,
    observedAt: OBSERVED_AT,
  });
  const property = result.properties[0]!;
  assert.equal(property.sourceRecordId, PROPERTY_PAGE_ID);
  assert.equal(property.externalSourceId, "AGENCY-OBJ-1001");
  assert.equal(property.externalPropertyKey, "AGENCY-OBJ-1001");
  assert.equal(property.agencyRelationship, "UNVERIFIED");
  assert.equal(property.canonicalPropertyStatus, "UNKNOWN");
  assert.equal(property.values.price_rub_amount, 12_500_000);
  assert.equal(property.values.price_rub, undefined);
  assert.equal(property.complexPageId, COMPLEX_PAGE_ID);
  assert.equal(property.complex?.sourcePageId, COMPLEX_PAGE_ID);
  assert.equal(property.sourceRevisionOrigin, "NOTION_LAST_EDITED_TIME_FALLBACK");
  assert.equal(property.readiness, "NEEDS_REVIEW");
  assert.equal(result.readiness, "PREVIEW_ONLY");
  assert.equal(result.snapshotConsistency, "UNVERIFIED");
  assert.equal(result.queueEligible, false);
  assert.ok(result.blockers.includes("CANONICAL_PROPERTY_IDENTITY_NOT_RECONCILED"));
});

test("mapper quarantines missing agency business ID", () => {
  const input = fixtures({ agencyId: "" });
  const result = mapNotionInventorySnapshots({
    propertySnapshot: input.propertySnapshot,
    complexSnapshot: input.complexSnapshot,
    observedAt: OBSERVED_AT,
  });
  assert.equal(result.properties[0]?.readiness, "QUARANTINED");
  assert.ok(result.properties[0]?.issues.some(issue => issue.code === "AGENCY_SOURCE_ID_MISSING"));
});

test("mapper quarantines duplicate agency business IDs within namespace", () => {
  const input = fixtures();
  const original = input.propertySnapshot.pages[0]!;
  const duplicate = { ...original, pageId: "33333333-3333-4333-8333-333333333333" };
  const propertySnapshot = { ...input.propertySnapshot, pages: [original, duplicate], recordsSeen: 2 };
  const result = mapNotionInventorySnapshots({
    propertySnapshot,
    complexSnapshot: input.complexSnapshot,
    observedAt: OBSERVED_AT,
  });
  assert.ok(result.properties.every(property => property.readiness === "QUARANTINED"));
  assert.ok(result.properties.every(property => property.issues.some(issue => issue.code === "DUPLICATE_AGENCY_SOURCE_ID")));
});

test("mapper quarantines missing or multiple residential-complex relations", () => {
  for (const relation of [[], [COMPLEX_PAGE_ID, "33333333-3333-4333-8333-333333333333"]]) {
    const input = fixtures({ complexRelation: relation });
    const result = mapNotionInventorySnapshots({
      propertySnapshot: input.propertySnapshot,
      complexSnapshot: input.complexSnapshot,
      observedAt: OBSERVED_AT,
    });
    assert.equal(result.properties[0]?.readiness, "QUARANTINED");
  }
});

test("mapper rejects incomplete snapshots instead of mapping a partial portfolio", () => {
  const input = fixtures();
  const propertySnapshot = { ...input.propertySnapshot, readStatus: "INCOMPLETE" as const };
  assert.throws(() => mapNotionInventorySnapshots({
    propertySnapshot,
    complexSnapshot: input.complexSnapshot,
    observedAt: OBSERVED_AT,
  }), /NOTION_SNAPSHOT_INCOMPLETE/);
});

test("mapper quarantines select values not present in the discovered schema", () => {
  const input = fixtures();
  const propertyPage = input.propertySnapshot.pages[0]!;
  const properties = {
    ...propertyPage.properties,
    property_status: {
      id: input.propertySchema.find(entry => entry.name === "property_status")!.id,
      type: "select",
      select: { name: "Неизвестный новый статус" },
    },
  };
  const propertySnapshot = {
    ...input.propertySnapshot,
    pages: [{ ...propertyPage, properties }],
  };
  const result = mapNotionInventorySnapshots({
    propertySnapshot,
    complexSnapshot: input.complexSnapshot,
    observedAt: OBSERVED_AT,
  });
  assert.equal(result.properties[0]?.readiness, "QUARANTINED");
  assert.ok(result.properties[0]?.issues.some(issue => issue.code === "UNKNOWN_SELECT_OPTION"));
});

test("mapper quarantines source identity conflicts without trusting a positive Notion status", () => {
  const input = fixtures();
  const propertyPage = input.propertySnapshot.pages[0]!;
  const identityProperty = input.propertySchema.find(entry => entry.name === "identity_status")!;
  const properties = {
    ...propertyPage.properties,
    identity_status: {
      id: identityProperty.id,
      type: "select",
      select: { name: "Дубликат" },
    },
  };
  const propertySnapshot = { ...input.propertySnapshot, pages: [{ ...propertyPage, properties }] };
  const result = mapNotionInventorySnapshots({
    propertySnapshot,
    complexSnapshot: input.complexSnapshot,
    observedAt: OBSERVED_AT,
  });
  assert.equal(result.properties[0]?.readiness, "QUARANTINED");
  assert.ok(result.properties[0]?.issues.some(issue => issue.code === "SOURCE_IDENTITY_REQUIRES_REVIEW"));
});


test("mapper uses Notion plain_text for rich-text mentions and quarantines unrenderable segments", () => {
  const input = fixtures();
  const propertyPage = input.propertySnapshot.pages[0]!;
  const addressEntry = input.propertySchema.find(entry => entry.name === "address")!;
  const addressValue = {
    id: addressEntry.id,
    type: "rich_text",
    rich_text: [{ type: "mention", plain_text: "Москва, улица Тестовая" }],
  };
  const propertySnapshot = {
    ...input.propertySnapshot,
    pages: [{ ...propertyPage, properties: { ...propertyPage.properties, address: addressValue } }],
  };
  const mapped = mapNotionInventorySnapshots({
    propertySnapshot,
    complexSnapshot: input.complexSnapshot,
    observedAt: OBSERVED_AT,
  });
  assert.equal(mapped.properties[0]?.values.address, "Москва, улица Тестовая");

  const invalidSnapshot = {
    ...propertySnapshot,
    pages: [{
      ...propertyPage,
      properties: {
        ...propertyPage.properties,
        address: { id: addressEntry.id, type: "rich_text", rich_text: [{ type: "equation" }] },
      },
    }],
  };
  const invalid = mapNotionInventorySnapshots({
    propertySnapshot: invalidSnapshot,
    complexSnapshot: input.complexSnapshot,
    observedAt: OBSERVED_AT,
  });
  assert.equal(invalid.properties[0]?.readiness, "QUARANTINED");
  assert.ok(invalid.properties[0]?.issues.some(issue => issue.code === "INVALID_TYPED_VALUE"));
});


test("Notion identity reference preserves all four namespaced identity dimensions", () => {
  const input = fixtures();
  const result = mapNotionInventorySnapshots({
    propertySnapshot: input.propertySnapshot,
    complexSnapshot: input.complexSnapshot,
    observedAt: OBSERVED_AT,
  });
  assert.deepEqual(toNotionPropertyIdentityReference(result.properties[0]!), {
    sourceKey: "notion_property_inventory_v1",
    sourceRecordId: PROPERTY_PAGE_ID,
    sourceNamespace: "agency_inventory_v1",
    externalPropertyKey: "AGENCY-OBJ-1001",
  });
});

test("same external property key in different business namespaces is not a duplicate", () => {
  const input = fixtures();
  const first = input.propertySnapshot.pages[0]!;
  const sourceNamespaceEntry = input.propertySchema.find(entry => entry.name === "source_namespace")!;
  const secondProperties = {
    ...first.properties,
    source_namespace: {
      id: sourceNamespaceEntry.id,
      type: "rich_text",
      rich_text: [{ type: "text", plain_text: "partner_inventory_v2", text: { content: "partner_inventory_v2" } }],
    },
  };
  const second = { ...first, pageId: "33333333-3333-4333-8333-333333333333", properties: secondProperties };
  const propertySnapshot = { ...input.propertySnapshot, pages: [first, second], recordsSeen: 2 };
  const result = mapNotionInventorySnapshots({
    propertySnapshot,
    complexSnapshot: input.complexSnapshot,
    observedAt: OBSERVED_AT,
  });
  assert.ok(result.properties.every(property => property.readiness === "NEEDS_REVIEW"));
  assert.ok(result.properties.every(property => !property.issues.some(issue => issue.code === "DUPLICATE_AGENCY_SOURCE_ID")));
});
