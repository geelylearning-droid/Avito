import test from "node:test";
import assert from "node:assert/strict";
import { extractPassportSuggestions, extractPassportText, normalizePassportText } from "../src/application/content/passport-import.js";

test("passport text normalization rejects empty or scanned-document text", () => {
  assert.throws(() => normalizePassportText(" \n\t "), /не найден текст/);
  assert.equal(normalizePassportText(" Город: Казань\r\n\r\nПлощадь: 54,2 "), "Город: Казань\n\nПлощадь: 54,2");
});

test("passport field extraction maps only explicitly labelled values", () => {
  const fields = extractPassportSuggestions([
    "Город: Казань",
    "Район: Советский",
    "ЖК: Солнечный город",
    "Адрес: улица Лесная, 4",
    "Комнатность: 2",
    "Общая площадь: 54,2",
    "Площадь кухни: 11",
    "Цена: 8 500 000 руб.",
    "Этаж: 7 из 17",
    "Особенности: гардеробная, лоджия",
  ].join("\n"));
  assert.equal(fields.city, "Казань");
  assert.equal(fields.district, "Советский");
  assert.equal(fields.complex, "Солнечный город");
  assert.equal(fields.rooms, "2");
  assert.equal(fields.area, "54.2");
  assert.equal(fields.kitchenArea, "11");
  assert.equal(fields.floor, "7");
  assert.equal(fields.price, "8500000");
  assert.equal(fields.features, "гардеробная, лоджия");
});

test("passport parser rejects unsupported formats and malformed signatures", async () => {
  await assert.rejects(extractPassportText("passport.doc", "application/msword", Buffer.from("DOC")), /только текстовые файлы DOCX и PDF/);
  await assert.rejects(extractPassportText("passport.pdf", "application/pdf", Buffer.from("not a pdf")), /сигнатура|корректным PDF/);
  await assert.rejects(extractPassportText("passport.docx", "application/octet-stream", Buffer.from("not a zip")), /корректным DOCX/);
});


test("passport review requires every extracted suggestion to be explicitly confirmed", async () => {
  const { validateReviewedPassportFields, reviewedPassportFieldsMatch } = await import("../src/application/content/passport-import.js");
  const suggestions = { city: "Казань", area: "54.2", price: "8500000" };
  assert.deepEqual(validateReviewedPassportFields(suggestions, { city: "Казань", area: "54.2", price: "9000000" }), { city: "Казань", area: "54.2", price: "9000000" });
  assert.throws(() => validateReviewedPassportFields(suggestions, { city: "Казань", area: "54.2" }), /Не подтверждено поле паспорта: price/);
  const reviewed = { city: "Казань", area: "54.2", price: "9000000" };
  assert.equal(reviewedPassportFieldsMatch(reviewed, { ...reviewed }), true);
  assert.equal(reviewedPassportFieldsMatch(reviewed, { ...reviewed, price: "8500000" }), false);
});
