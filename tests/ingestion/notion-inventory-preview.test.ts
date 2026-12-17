import assert from "node:assert/strict";
import test from "node:test";
import {
  NOTION_COMPLEX_REQUIRED_TYPES,
  NOTION_PROPERTY_REQUIRED_TYPES,
} from "../../src/infrastructure/notion/notion-inventory-mapper.js";
import { previewNotionInventory } from "../../src/application/ingestion/notion-inventory-preview.js";
import type { NotionReadOnlyClient } from "../../src/infrastructure/notion/notion-readonly-client.js";

const COMPLEX_ID = "22222222-2222-4222-8222-222222222222";
const PROPERTY_ID = "11111111-1111-4111-8111-111111111111";
const OBSERVED_AT = "2026-12-17T17:00:00.000Z";

const SELECT_OPTIONS: Record<string, string[]> = {
  review_status: ["Не проверен", "На проверке", "Подтверждён", "Есть конфликт", "Отклонён"],
  identity_status: ["Не сопоставлен", "Сопоставлен", "Дубликат", "Требует решения"],
  property_status: ["Доступен", "Бронь", "Продан", "Недоступен", "Неизвестно"],
  agency_relationship: ["Собственный", "В работе по договору", "Партнёрский", "Другое", "Неизвестно"],
  deal_type: ["Продажа", "Аренда"],
  object_type: ["Квартира", "Апартаменты", "Дом", "Таунхаус", "Комната", "Участок", "Коммерческое помещение", "Другое"],
  building_class: ["Эконом", "Комфорт", "Бизнес", "Премиум", "Неизвестно"],
};

function schema(definition: Record<string, string>) {
  return Object.fromEntries(Object.entries(definition).map(([name, type], index) => [
    name,
    {
      id: `property-${index + 1}`,
      type,
      ...(type === "select" ? { select: { options: (SELECT_OPTIONS[name] ?? []).map(option => ({ name: option })) } } : {}),
    },
  ]));
}

function pageProperties(definition: Record<string, string>, ids: Record<string, string>, values: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(definition).map(([name, type]) => {
    const value = values[name];
    const payload = type === "title" || type === "rich_text"
      ? { [type]: value == null ? [] : [{ type: "text", text: { content: String(value) } }] }
      : type === "number" ? { number: value ?? null }
      : type === "select" ? { select: value == null ? null : { name: String(value) } }
      : type === "date" ? { date: value == null ? null : { start: String(value) } }
      : type === "url" ? { url: value ?? null }
      : type === "relation" ? { relation: Array.isArray(value) ? value.map(id => ({ id })) : [], has_more: false }
      : {};
    return [name, { id: ids[name], type, ...payload }];
  }));
}

test("preview use case returns read-only PREVIEW_ONLY result and never enables queue", async () => {
  const propertyDefinition = NOTION_PROPERTY_REQUIRED_TYPES as Record<string, string>;
  const complexDefinition = NOTION_COMPLEX_REQUIRED_TYPES as Record<string, string>;
  const propertySchema = schema(propertyDefinition);
  const complexSchema = schema(complexDefinition);
  const propertyIds = Object.fromEntries(Object.entries(propertySchema).map(([name, item]) => [name, item.id]));
  const complexIds = Object.fromEntries(Object.entries(complexSchema).map(([name, item]) => [name, item.id]));
  const fakeClient = {
    retrieveDataSource: async (id: string) => ({
      object: "data_source",
      properties: id === "property-source" ? propertySchema : complexSchema,
    }),
    queryDataSource: async (id: string) => ({
      results: [{
        id: id === "property-source" ? PROPERTY_ID : COMPLEX_ID,
        last_edited_time: "2026-12-17T16:00:00.000Z",
        url: `https://www.notion.so/${id}`,
        properties: id === "property-source"
          ? pageProperties(propertyDefinition, propertyIds, {
              object_title: "Квартира",
              source_namespace: "agency_inventory_v1",
              source_record_id: "AGENCY-1",
              complex: [COMPLEX_ID],
              review_status: "Не проверен",
            })
          : pageProperties(complexDefinition, complexIds, {
              complex_name: "ЖК",
              source_namespace: "complex_registry_v1",
              complex_source_id: "COMPLEX-1",
              review_status: "Не проверен",
            }),
      }],
      has_more: false,
      next_cursor: null,
    }),
  } as unknown as NotionReadOnlyClient;

  const preview = await previewNotionInventory({
    client: fakeClient,
    propertyDataSourceId: "property-source",
    complexDataSourceId: "complex-source",
    scopeKey: "agency-portfolio",
    observedAt: OBSERVED_AT,
  });

  assert.equal(preview.status, "PREVIEW_ONLY");
  assert.equal(preview.queueEligible, false);
  assert.equal(preview.summary.propertiesRead, 1);
  assert.equal(preview.summary.complexesRead, 1);
  assert.equal(preview.mapped?.properties[0]?.externalSourceId, "AGENCY-1");
  assert.equal(preview.mapped?.properties[0]?.canonicalPropertyStatus, "UNKNOWN");
  assert.ok(preview.blockers.includes("QUEUE_DISABLED"));
});

test("preview use case returns a safe FAILED result when a source cannot be read", async () => {
  const fakeClient = {
    retrieveDataSource: async () => ({ object: "database", properties: {} }),
    queryDataSource: async () => ({ results: [], has_more: false, next_cursor: null }),
  } as unknown as NotionReadOnlyClient;
  const preview = await previewNotionInventory({
    client: fakeClient,
    propertyDataSourceId: "wrong-source",
    complexDataSourceId: "complex-source",
    scopeKey: "agency-portfolio",
    observedAt: OBSERVED_AT,
  });
  assert.equal(preview.status, "FAILED");
  assert.equal(preview.queueEligible, false);
  assert.equal(preview.error?.code, "NOTION_PREVIEW_FAILED");
});
