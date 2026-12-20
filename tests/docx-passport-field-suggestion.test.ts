import assert from "node:assert/strict";
import test from "node:test";
import { suggestDocxPassportField } from "../src/integrations/property-collector/docx-passport-field-suggestion.js";

test("maps exact DOCX labels to existing passport fields", () => {
  const cases = [
    ["Площадь квартиры, м²", "LOT", "property.area"],
    ["Общая площадь квартиры (м²)", "LOT", "property.area"],
    ["Общая площадь, кв. м", "LOT", "property.area"],
    ["Общая площадь, м²", "LOT", "property.area"],
    ["Стоимость квартиры, руб.", "LOT", "property.price"],
    ["Цена за квартиру, руб.", "LOT", "property.price"],
    ["Стоимость лота, руб.", "LOT", "property.price"],
    ["Количество комнат", "LOT", "property.rooms"],
    ["Валюта цены", "LOT", "property.currency"],
    ["Застройщик", "COMPLEX", "property.developer"],
    ["Наименование застройщика", "COMPLEX", "property.developer"],
    ["Название жилого комплекса", "COMPLEX", "property.name"],
    ["Название проекта", "COMPLEX", "property.name"],
    ["Наименование ЖК", "COMPLEX", "property.name"],
    ["Описание ЖК", "COMPLEX", "property.description"],
    ["Адрес корпуса", "BUILDING", "property.street"],
    ["Наименование корпуса", "BUILDING", "property.name"],
    ["Индекс ЖК", "COMPLEX", "property.postal_code"],
  ] as const;

  for (const [label, scope, fieldKey] of cases) {
    assert.equal(suggestDocxPassportField(label)?.scope, scope, label + " should map to the expected scope");
    assert.equal(suggestDocxPassportField(label)?.fieldKey, fieldKey, label + " should map to the expected field");
  }
});

test("rejects ambiguous partial matches for area, price and room labels", () => {
  for (const label of [
    "Площадь кухни",
    "Общая площадь кухни, м²",
    "Общая площадь кухни",
    "Цена за м²",
    "Стоимость квадратного метра",
    "Количество комнат в квартире",
  ]) {
    assert.equal(suggestDocxPassportField(label), undefined, label + " must not receive an ambiguous suggestion");
  }
});

test("normalizes Russian labels, whitespace, ё and common trailing units", () => {
  assert.equal(suggestDocxPassportField("  ПЛОЩАДЬ   КВАРТИРЫ, М²  ")?.fieldKey, "property.area");
  assert.equal(suggestDocxPassportField("Стоимость квартиры — руб")?.fieldKey, "property.price");
  assert.equal(suggestDocxPassportField("Девелопер")?.fieldKey, "property.developer");
  assert.equal(suggestDocxPassportField("Почтовый индекс ЖК")?.fieldKey, "property.postal_code");
  assert.equal(suggestDocxPassportField("   "), undefined);
});
