import assert from "node:assert/strict";
import test from "node:test";
import { suggestPdfPassportField } from "../src/integrations/property-collector/pdf-passport-field-suggestion.js";

test("maps exact PDF labels to existing passport fields", () => {
  const cases = [
    ["Площадь квартиры, м²", "LOT", "property.area"],
    ["Общая площадь квартиры (м²)", "LOT", "property.area"],
    ["Стоимость квартиры, руб.", "LOT", "property.price"],
    ["Количество комнат", "LOT", "property.rooms"],
    ["Валюта цены", "LOT", "property.currency"],
    ["Застройщик", "COMPLEX", "property.developer"],
    ["Название жилого комплекса", "COMPLEX", "property.name"],
    ["Описание ЖК", "COMPLEX", "property.description"],
    ["Адрес корпуса", "BUILDING", "property.street"],
    ["Индекс ЖК", "COMPLEX", "property.postal_code"],
  ] as const;

  for (const [label, scope, fieldKey] of cases) {
    assert.equal(suggestPdfPassportField(label)?.scope, scope, label + " should map to the expected scope");
    assert.equal(suggestPdfPassportField(label)?.fieldKey, fieldKey, label + " should map to the expected field");
  }
});

test("rejects ambiguous partial matches for area, price and room labels", () => {
  for (const label of [
    "Площадь кухни",
    "Общая площадь кухни, м²",
    "Цена за м²",
    "Стоимость квадратного метра",
    "Количество комнат в квартире",
  ]) {
    assert.equal(suggestPdfPassportField(label), undefined, label + " must not receive an ambiguous suggestion");
  }
});

test("normalizes Russian labels, whitespace, ё and common trailing units", () => {
  assert.equal(suggestPdfPassportField("  ПЛОЩАДЬ   КВАРТИРЫ, М²  ")?.fieldKey, "property.area");
  assert.equal(suggestPdfPassportField("Стоимость квартиры — руб")?.fieldKey, "property.price");
  assert.equal(suggestPdfPassportField("Девелопер")?.fieldKey, "property.developer");
  assert.equal(suggestPdfPassportField("Почтовый индекс ЖК")?.fieldKey, "property.postal_code");
  assert.equal(suggestPdfPassportField("   "), undefined);
});
