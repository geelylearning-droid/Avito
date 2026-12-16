import assert from "node:assert/strict";
import test from "node:test";
import {
  extractPassportFieldCandidates,
  extractPassportText,
} from "../src/application/content/passport-import.js";
import {
  reviewAndImportPassportDocument,
} from "../src/application/content/passport-knowledge-import.js";
import type { PostgresPropertyKnowledgeStore } from "../src/infrastructure/db/postgres-property-knowledge-store.js";
import { createSyntheticPassportDocx } from "./helpers/synthetic-passport-docx.js";

const STRUCTURED_TABLE = [
  ["Город", "Воронеж", "Подтверждено"],
  ["ЖК", "Северный квартал", "Подтверждено"],
  ["Комнатность", "1", "Подтверждено"],
  ["Общая площадь", "47,15 м²", "Подтверждено"],
  ["Этаж", "8", "Подтверждено"],
  ["Этажей в доме", "17", "Подтверждено"],
];

const FREE_TEXT = [
  ["Город: Воронеж"],
  ["Адрес: г. Воронеж, улица Примерная, дом 10"],
  ["Комнатность: 2"],
  ["Общая площадь: 63,4 кв. м"],
  ["Ориентация окон: запад"],
  ["Цена: 7 200 000 руб."],
];

const INCOMPLETE_CONFLICTING = [
  ["Город", "Воронеж", "Из паспорта"],
  ["Комнатность", "1", "Из паспорта"],
  ["Общая площадь", "47,15", "Таблица"],
  ["Общая площадь", "47,51", "Текстовое примечание"],
  ["Цена", "6500000", "Сводка"],
  ["Цена", "6700000", "Текстовое примечание"],
  ["Этажей в доме", "17", "Таблица"],
  ["Этажей в доме", "18", "Примечание"],
  ["Ориентация окон", "юг", "Предварительно"],
  ["Ориентация окон", "север", "Другое примечание"],
  ["Площадь кухни", "не указано", "Нет данных"],
];

test("synthetic structured passport extracts normalized candidates", async () => {
  const bytes = createSyntheticPassportDocx(STRUCTURED_TABLE);
  const text = await extractPassportText(
    "structured.docx",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    bytes,
  );
  const candidates = extractPassportFieldCandidates(text);

  assert.deepEqual(candidates.city, ["Воронеж"]);
  assert.deepEqual(candidates.area, ["47.15"]);
  assert.deepEqual(candidates.floorsTotal, ["17"]);
});

test("synthetic free-text passport extracts fields without assuming missing facts", async () => {
  const bytes = createSyntheticPassportDocx(FREE_TEXT);
  const text = await extractPassportText(
    "free-text.docx",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    bytes,
  );
  const candidates = extractPassportFieldCandidates(text);

  assert.deepEqual(candidates.rooms, ["2"]);
  assert.deepEqual(candidates.area, ["63.4"]);
  assert.deepEqual(candidates.windowOrientation, ["запад"]);
  assert.deepEqual(candidates.price, ["7200000"]);
  assert.equal(candidates.kitchenArea, undefined);
});

test("incomplete passport preserves all conflicting candidates instead of choosing one", async () => {
  const bytes = createSyntheticPassportDocx(INCOMPLETE_CONFLICTING);
  const text = await extractPassportText(
    "incomplete-conflicting.docx",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    bytes,
  );
  const candidates = extractPassportFieldCandidates(text);

  assert.deepEqual(candidates.area, ["47.15", "47.51"]);
  assert.deepEqual(candidates.price, ["6500000", "6700000"]);
  assert.deepEqual(candidates.floorsTotal, ["17", "18"]);
  assert.deepEqual(candidates.windowOrientation, ["юг", "север"]);
  assert.equal(candidates.kitchenArea, undefined);
});

class ReviewDb {
  constructor(private readonly includeFeatureFields = false) {}
  status = "EXTRACTED";
  propertyId: string | null = null;
  reviewedFields: Record<string, string> | null = null;

  async query(sql: string, values: any[] = []): Promise<{ rows: any[] }> {
    if (sql.startsWith("SELECT extracted_fields")) {
      return this.status === "EXTRACTED" || (this.status === "REVIEWED" && this.propertyId === values[1])
        ? { rows: [{ extracted_fields: values[0] === "passport-1" ? { city: "Воронеж", area: "47.15", floorsTotal: "17", ...(this.includeFeatureFields ? { features: "Балкон\nКладовая", transport: "Остановка рядом\nМетро в перспективе" } : {}) } : {} }] }
        : { rows: [] };
    }
    if (sql.includes("INSERT INTO passport_document_reviews")) {
      this.status = "REVIEWED";
      this.propertyId = values[1];
      this.reviewedFields = JSON.parse(values[2]);
      return { rows: [{ passport_id: values[0] }] };
    }
    throw new Error("Unexpected review SQL: " + sql);
  }
}

test("employee-reviewed passport fields flow into PKP as pending review facts", async () => {
  const db = new ReviewDb();
  const calls: Array<{ propertyId: string; passportId: string; scope: string; fieldKey: string; value: string }> = [];
  const fakeKnowledge = {
    async ensureProfile(propertyId: string) { assert.equal(propertyId, "property-1"); },
    async upsertReviewedPassportFact(input: any) {
      calls.push(input);
      return "fact-" + input.fieldKey;
    },
  } as unknown as PostgresPropertyKnowledgeStore;

  const submitted = { city: "Воронеж", area: "47.15", floorsTotal: "17" };
  const result = await reviewAndImportPassportDocument(
    db,
    fakeKnowledge,
    "passport-1",
    "property-1",
    submitted,
    "11111111-1111-4111-8111-111111111111", "2026-12-16T00:00:00.000Z",
  );

  assert.equal(result.status, "pending_review");
  assert.deepEqual(result.importedFactIds, ["fact-city", "fact-area", "fact-floorsTotal"]);
  assert.deepEqual(calls.map(call => [call.fieldKey, call.scope]), [
    ["city", "location"],
    ["area", "unit"],
    ["floorsTotal", "building"],
  ]);
  assert.ok(calls.every(call => call.passportId === "passport-1"));
});


test("passport feature and transport lines become individually verifiable PKP facts", async () => {
  const db = new ReviewDb(true);
  const calls: Array<{ propertyId: string; passportId: string; scope: string; fieldKey: string; value: string }> = [];
  const fakeKnowledge = {
    async ensureProfile(propertyId: string) { assert.equal(propertyId, "property-1"); },
    async upsertReviewedPassportFact(input: any) {
      calls.push(input);
      return "fact-" + input.fieldKey;
    },
  } as unknown as PostgresPropertyKnowledgeStore;

  const result = await reviewAndImportPassportDocument(
    db,
    fakeKnowledge,
    "passport-1",
    "property-1",
    {
      city: "Воронеж",
      area: "47.15",
      floorsTotal: "17",
      features: "Балкон\nКладовая",
      transport: "Остановка рядом\nМетро в перспективе",
    },
    "11111111-1111-4111-8111-111111111111", "2026-12-16T00:00:00.000Z",
  );
  assert.equal(result.importedFactIds.length, 7);
  assert.deepEqual(
    calls
      .filter(call => /^(?:feature|transport)\d+$/.test(call.fieldKey))
      .map(call => [call.fieldKey, call.scope, call.value]),
    [
      ["feature1", "unit", "Балкон"],
      ["feature2", "unit", "Кладовая"],
      ["transport1", "location", "Остановка рядом"],
      ["transport2", "location", "Метро в перспективе"],
    ],
  );
});
