import test from "node:test";
import assert from "node:assert/strict";
import { extractPassportSuggestions, extractPassportText, normalizePassportText } from "../src/application/content/passport-import.js";

test("passport text normalization rejects empty or scanned-document text", () => {
  assert.throws(() => normalizePassportText(" \n\t "), /не найден текст/);
  assert.equal(normalizePassportText(" Город: Казань\r\n\r\nПлощадь: 54,2 "), "Город: Казань\n\nПлощадь: 54,2");
});

test("passport text normalization preserves DOCX table cell delimiters", () => {
  assert.equal(normalizePassportText("Адрес\tг. Воронеж, ул. Кольцовская, д. 15\tПодтверждено"), "Адрес\tг. Воронеж, ул. Кольцовская, д. 15\tПодтверждено");
});

test("passport field extraction maps only explicitly labelled inline values", () => {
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
  assert.equal(fields.address, "улица Лесная, 4");
  assert.equal(fields.rooms, "2");
  assert.equal(fields.area, "54.2");
  assert.equal(fields.kitchenArea, "11");
  assert.equal(fields.floor, "7");
  assert.equal(fields.price, "8500000");
  assert.equal(fields.features, "гардеробная, лоджия");
});

test("table-shaped K-15 passport excerpt extracts building identity but not apartment inventory as apartment facts", () => {
  const fields = extractPassportSuggestions([
    "Поле\tЗначение\tСтатус",
    "Название проекта\tКлубный дом «К-15» / ЖК «К15»\tПодтверждено сайтом застройщика",
    "Адрес\tг. Воронеж, ул. Кольцовская, д. 15\tПодтверждено",
    "Район\tЦентральный\tУказан застройщиком",
    "Характеристика\tЗначение\tСтатус / комментарий",
    "Количество квартир\t74\tПодтверждено сайтом застройщика",
    "Этажность\tВ источниках встречаются 7–9, 8–10 и 10 этажей\tРАСХОЖДЕНИЕ — сверить",
    "Подземный паркинг\t76 мест по сайту; 70 мест в каталогах\tРАСХОЖДЕНИЕ",
    "Тип по источнику\tПлощади из опубликованных планировок\tПримечание",
    "1-комнатные\t46,33; 47,15; 62,42; 78,94 м²\tПлощади отдельных планировок",
    "Поле\tЗначение",
    "Количество комнат\tНЕ УКАЗАНО",
    "Общая площадь\tНЕ УКАЗАНА",
    "Площадь кухни / кухни-гостиной\tНЕ УКАЗАНА",
    "Этаж\tНЕ УКАЗАН",
    "Цена\tНЕ УКАЗАНА",
  ].join("\n"));
  assert.equal(fields.complex, "Клубный дом «К-15» / ЖК «К15»");
  assert.equal(fields.address, "г. Воронеж, ул. Кольцовская, д. 15");
  assert.equal(fields.city, "Воронеж");
  assert.equal(fields.district, "Центральный");
  assert.equal(fields.floorsTotal, undefined);
  assert.equal(fields.rooms, undefined);
  assert.equal(fields.area, undefined);
  assert.equal(fields.kitchenArea, undefined);
  assert.equal(fields.floor, undefined);
  assert.equal(fields.price, undefined);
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
