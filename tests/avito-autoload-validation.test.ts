import assert from "node:assert/strict";
import test from "node:test";
import {
  validateAvitoAutoloadXmlRecord,
} from "../src/application/ingestion/avito-autoload-validation.js";
import type {
  AvitoAutoloadField,
  AvitoAutoloadFieldContent,
} from "../src/integrations/avito/autoload-category-schema.js";

function rule(input: Partial<AvitoAutoloadFieldContent> = {}): AvitoAutoloadFieldContent {
  return {
    values: [],
    dependencies: [],
    dependenciesText: [],
    warnings: [],
    raw: {},
    ...input,
  };
}

function field(
  tag: string,
  content: AvitoAutoloadFieldContent[],
  children: AvitoAutoloadField[] = [],
): AvitoAutoloadField {
  return { tag, feedFormats: ["xml"], content, children, raw: {} };
}

test("Avito XML validator enforces required fields, exact select values and numeric ranges", () => {
  const fields = [
    field("OperationType", [rule({
      fieldType: "select", dataType: "string", required: true,
      values: [{ value: "Продам" }, { value: "Сдам" }],
    })]),
    field("Price", [rule({
      fieldType: "input", dataType: "integer", required: true,
      valuesRange: { min: 1, max: 100_000_000 },
    })]),
  ];

  const valid = validateAvitoAutoloadXmlRecord(fields, { OperationType: "Продам", Price: "12500000" });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, []);

  const invalid = validateAvitoAutoloadXmlRecord(fields, { OperationType: "Продам квартиру", Price: "0" });
  assert.equal(invalid.valid, false);
  assert.deepEqual(invalid.errors.map((issue) => issue.code), [
    "FIELD_VALUE_NOT_ALLOWED",
    "FIELD_VALUE_BELOW_MINIMUM",
  ]);
});

test("Avito XML validator applies required dependencies to the selected category values", () => {
  const fields = [
    field("PropertyType", [rule({ fieldType: "select", dataType: "string", required: true, values: [{ value: "Квартира" }, { value: "Дом" }] })]),
    field("Rooms", [rule({
      fieldType: "select",
      dataType: "string",
      requiredByDependency: true,
      values: [{ value: "1" }, { value: "2" }, { value: "3" }],
      dependencies: [{
        action: "required",
        clause: "and",
        pairs: [{ clause: "value", source_field_tag: "PropertyType", values: ["Квартира"] }],
      }],
    })]),
  ];

  const apartmentMissingRooms = validateAvitoAutoloadXmlRecord(fields, { PropertyType: "Квартира" });
  assert.equal(apartmentMissingRooms.valid, false);
  assert.equal(apartmentMissingRooms.errors[0]?.code, "REQUIRED_FIELD_MISSING");

  const apartmentWithRooms = validateAvitoAutoloadXmlRecord(fields, { PropertyType: "Квартира", Rooms: "2" });
  assert.equal(apartmentWithRooms.valid, true);

  const houseWithoutRooms = validateAvitoAutoloadXmlRecord(fields, { PropertyType: "Дом" });
  assert.equal(houseWithoutRooms.valid, true);

  const houseWithUnavailableRooms = validateAvitoAutoloadXmlRecord(fields, { PropertyType: "Дом", Rooms: "2" });
  assert.equal(houseWithUnavailableRooms.valid, false);
  assert.equal(houseWithUnavailableRooms.errors[0]?.code, "FIELD_NOT_AVAILABLE");
});

test("Avito XML validator evaluates OR dependencies and multi-select checkbox values", () => {
  const fields = [
    field("PropertyType", [rule({ fieldType: "select", dataType: "string", required: true })]),
    field("Features", [rule({
      fieldType: "checkbox",
      dataType: "string",
      values: [{ value: "Балкон" }, { value: "Лифт" }],
      dependencies: [{
        action: "visible",
        clause: "or",
        pairs: [
          { clause: "value", source_field_tag: "PropertyType", values: ["Квартира"] },
          { clause: "value", source_field_tag: "PropertyType", values: ["Апартаменты"] },
        ],
      }],
    })]),
  ];
  const valid = validateAvitoAutoloadXmlRecord(fields, { PropertyType: "Квартира", Features: ["Балкон", "Лифт"] });
  assert.equal(valid.valid, true);
  const invalid = validateAvitoAutoloadXmlRecord(fields, { PropertyType: "Квартира", Features: ["Балкон", "Бассейн"] });
  assert.equal(invalid.errors[0]?.code, "FIELD_VALUE_NOT_ALLOWED");
});

test("Avito XML validator fails closed on overlapping rules and reports unresolved catalogs", () => {
  const fields = [
    field("RoomType", [
      rule({ fieldType: "input", dataType: "string" }),
      rule({ fieldType: "select", dataType: "string", values: [{ value: "Студия" }] }),
    ]),
    field("Developer", [rule({
      fieldType: "select", dataType: "string", isCatalog: true, valuesLinkJson: "https://example.invalid/catalog",
    })]),
  ];
  const result = validateAvitoAutoloadXmlRecord(fields, { RoomType: "Студия", Developer: "Застройщик" });
  assert.equal(result.valid, false);
  assert.equal(result.complete, false);
  assert.equal(result.errors[0]?.code, "FIELD_RULE_AMBIGUOUS");
  assert.equal(result.warnings[0]?.code, "FIELD_CATALOG_NOT_RESOLVED");
});

test("Avito XML validator distinguishes no known errors from a complete validation", () => {
  const fields = [
    field("Developer", [rule({
      fieldType: "select", dataType: "string", isCatalog: true,
      valuesLinkJson: "https://example.invalid/developers",
      warnings: [{ title: "Catalog update", content: "Use current developer catalogue" }],
    })]),
  ];
  const result = validateAvitoAutoloadXmlRecord(fields, {
    Developer: "Developer A",
    UnmappedTag: "unverified",
  });
  assert.equal(result.valid, true);
  assert.equal(result.complete, false);
  assert.deepEqual(result.warnings.map(issue => issue.code), [
    "AVITO_FIELD_WARNING",
    "FIELD_CATALOG_NOT_RESOLVED",
    "UNKNOWN_FIELD_IGNORED",
  ]);
});