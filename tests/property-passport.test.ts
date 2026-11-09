import test from "node:test";
import assert from "node:assert/strict";
import { extractPropertyPassportFacts } from "../src/application/content/property-passport.js";

test("extracts explicitly labelled property facts with line provenance", () => {
  const result = extractPropertyPassportFacts([
    "Город: Казань",
    "Комнат: 2",
    "Общая площадь: 61,4 м²",
    "Этаж: 7",
    "Этажей в доме: 17",
    "Цена: 12500000 руб.",
    "Ремонт: дизайнерский",
  ].join("\n"), "object.txt");

  assert.equal(result.status, "EXTRACTED");
  assert.equal(result.facts.find(x => x.key === "rooms")?.value, 2);
  assert.equal(result.facts.find(x => x.key === "areaM2")?.value, 61.4);
  assert.deepEqual(result.facts.find(x => x.key === "areaM2")?.sources[0], {
    sourceName: "object.txt", lineNumber: 3, quote: "Общая площадь: 61,4 м²",
  });
  assert.deepEqual(result.missingSuggestedFields, []);
});

test("extracts known fact labels from table rows without punctuation", () => {
  const result = extractPropertyPassportFacts("Комнат 2\\nОбщая площадь 61,4 м²\\nЦена 12500000");
  assert.equal(result.facts.find(fact => fact.key === "rooms")?.value, 2);
  assert.equal(result.facts.find(fact => fact.key === "areaM2")?.value, 61.4);
  assert.equal(result.facts.find(fact => fact.key === "priceRubles")?.value, 12500000);
});

test("retains PDF OCR page and confidence provenance on extracted facts", () => {
  const result = extractPropertyPassportFacts("Город: Казань", "scan.pdf", [
    { page: 2, extractionMethod: "PDF_OCR", confidence: 91 },
  ]);
  assert.deepEqual(result.facts[0]?.sources[0], {
    sourceName: "scan.pdf",
    lineNumber: 1,
    quote: "Город: Казань",
    pageNumber: 2,
    extractionMethod: "PDF_OCR",
    confidence: 91,
  });
});

test("marks repeated conflicting values instead of choosing one", () => {
  const result = extractPropertyPassportFacts([
    "Комнат: 2",
    "Комнатность: 3",
    "Общая площадь: 60 м²",
  ].join("\n"));

  const rooms = result.facts.find(x => x.key === "rooms");
  assert.equal(result.status, "NEEDS_REVIEW");
  assert.equal(rooms?.status, "CONFLICTING");
  assert.equal(rooms?.sources.length, 2);
});

test("does not infer facts from narrative or unknown labels", () => {
  const result = extractPropertyPassportFacts([
    "Просторная квартира в хорошем районе",
    "Метро в пяти минутах",
    "Количество комнат: две",
    "Площадь: не указана",
  ].join("\n"));

  assert.equal(result.status, "EMPTY");
  assert.equal(result.facts.length, 0);
  assert.equal(result.unsupportedLineCount, 4);
});

test("reports missing suggested fields and validates input limits", () => {
  const result = extractPropertyPassportFacts("Город: Казань\nЖК: Солнечный");
  assert.equal(result.status, "NEEDS_REVIEW");
  assert.deepEqual(result.missingSuggestedFields, ["rooms", "areaM2", "priceRubles"]);
  assert.throws(() => extractPropertyPassportFacts(" "), /пуст/);
  assert.throws(() => extractPropertyPassportFacts("x".repeat(100_001)), /100 000/);
});
