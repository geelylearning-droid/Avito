import assert from "node:assert/strict";
import test from "node:test";
import type { EditableDocumentBlock } from "../src/integrations/property-collector/docx-document-extractor.js";
import { buildDocxPassportMappingItems, buildDocxPassportSuggestedMappings, buildDocxPassportComplexAutoMappings } from "../src/integrations/property-collector/docx-passport-mapping.js";

function tableRow(label: string, value: string, rowIndex = 0): EditableDocumentBlock {
  return {
    kind: "TABLE",
    locator: "table[0]",
    rows: [{
      rowIndex,
      cells: [
        { rowIndex, cellIndex: 0, text: label, locator: `table[0]/row[${rowIndex}]/cell[0]` },
        { rowIndex, cellIndex: 1, text: value, locator: `table[0]/row[${rowIndex}]/cell[1]` },
      ],
    }],
  };
}

test("turns a recognized DOCX label/value row into a suggested value candidate", () => {
  const [label, value] = buildDocxPassportMappingItems([
    tableRow("Площадь квартиры, м²", "68,4 м²"),
  ]);
  assert.ok(label);
  assert.ok(value);

  assert.equal(label.text, "Площадь квартиры, м²");
  assert.equal(label.isLabelCell, true);
  assert.equal(label.suggestion, undefined);
  assert.equal(value.text, "68,4 м²");
  assert.equal(value.isLabelCell, false);
  assert.deepEqual(value.context, "Площадь квартиры, м²");
  assert.deepEqual(value.suggestion, {
    scope: "LOT",
    fieldKey: "property.area",
    label: "Площадь квартиры",
  });
});

test("does not turn a label cell into a fact value or infer a field from an unknown label", () => {
  const items = buildDocxPassportMappingItems([
    tableRow("Площадь кухни", "12 м²"),
    tableRow("Комментарий менеджера", "Проверить планировку", 1),
  ]);

  assert.equal(items.length, 4);
  const [first, second, third, fourth] = items;
  assert.ok(first);
  assert.ok(second);
  assert.ok(third);
  assert.ok(fourth);
  assert.equal(first.isLabelCell, true);
  assert.equal(second.suggestion, undefined);
  assert.equal(second.context, "Площадь кухни");
  assert.equal(third.isLabelCell, true);
  assert.equal(fourth.suggestion, undefined);
  assert.equal(fourth.context, "Комментарий менеджера");
});

test("does not infer label/value semantics when a table row has an empty cell", () => {
  const items = buildDocxPassportMappingItems([{
    kind: "TABLE",
    locator: "table[0]",
    rows: [{
      rowIndex: 0,
      cells: [
        { rowIndex: 0, cellIndex: 0, text: "Цена", locator: "table[0]/row[0]/cell[0]" },
        { rowIndex: 0, cellIndex: 1, text: "", locator: "table[0]/row[0]/cell[1]" },
      ],
    }],
  }]);

  assert.equal(items.length, 1);
  const item = items[0];
  assert.ok(item);
  assert.equal(item.text, "Цена");
  assert.equal(item.isLabelCell, false);
  assert.equal(item.context, undefined);
  assert.equal(item.suggestion, undefined);
});

test("preserves non-table DOCX text blocks as independently mappable values", () => {
  const items = buildDocxPassportMappingItems([{
    kind: "PARAGRAPH",
    locator: "paragraph[0]",
    text: "Квартира с видом на парк",
  }]);

  assert.deepEqual(items, [{
    locator: "paragraph[0]",
    text: "Квартира с видом на парк",
    kind: "PARAGRAPH",
    isLabelCell: false,
  }]);
});


test("bulk DOCX suggestions apply only to the explicitly selected subject and matching scope", async () => {
  const { buildDocxPassportSuggestedMappings, buildDocxPassportMappingItems } =
    await import("../src/integrations/property-collector/docx-passport-mapping.js");
  const blocks = [{
    kind: "TABLE" as const, locator: "table[0]",
    rows: [
      { rowIndex: 0, cells: [
        { rowIndex: 0, cellIndex: 0, text: "Площадь квартиры", locator: "table[0]/row[0]/cell[0]" },
        { rowIndex: 0, cellIndex: 1, text: "64,2", locator: "table[0]/row[0]/cell[1]" },
      ] },
      { rowIndex: 1, cells: [
        { rowIndex: 1, cellIndex: 0, text: "Застройщик", locator: "table[0]/row[1]/cell[0]" },
        { rowIndex: 1, cellIndex: 1, text: "Девелопер", locator: "table[0]/row[1]/cell[1]" },
      ] },
      { rowIndex: 2, cells: [
        { rowIndex: 2, cellIndex: 0, text: "Цена за м²", locator: "table[0]/row[2]/cell[0]" },
        { rowIndex: 2, cellIndex: 1, text: "150000", locator: "table[0]/row[2]/cell[1]" },
      ] },
    ],
  }];
  const items = buildDocxPassportMappingItems(blocks);
  assert.deepEqual(buildDocxPassportSuggestedMappings(items, { scope: "LOT", subjectId: "lot-2" }), [
    { locator: "table[0]/row[0]/cell[1]", fieldKey: "property.area", scope: "LOT", subjectId: "lot-2" },
  ]);
  assert.deepEqual(buildDocxPassportSuggestedMappings(items, { scope: "COMPLEX", subjectId: "complex-1" }), [
    { locator: "table[0]/row[1]/cell[1]", fieldKey: "property.developer", scope: "COMPLEX", subjectId: "complex-1" },
  ]);
  assert.deepEqual(buildDocxPassportSuggestedMappings(items, { scope: "LOT", subjectId: "" }), []);
});


test("maps a three-cell label/value/unit row and preserves the explicit unit", async () => {
  const { buildDocxPassportMappingItems, buildDocxPassportSuggestedMappings } =
    await import("../src/integrations/property-collector/docx-passport-mapping.js");
  const items = buildDocxPassportMappingItems([{
    kind: "TABLE",
    locator: "table[1]",
    rows: [{
      rowIndex: 0,
      cells: [
        { rowIndex: 0, cellIndex: 0, text: "Общая площадь", locator: "table[1]/row[0]/cell[0]" },
        { rowIndex: 0, cellIndex: 1, text: "68,4", locator: "table[1]/row[0]/cell[1]" },
        { rowIndex: 0, cellIndex: 2, text: "м²", locator: "table[1]/row[0]/cell[2]" },
      ],
    }],
  }]);
  assert.equal(items.length, 3);
  assert.equal(items[0]?.isLabelCell, true);
  assert.equal(items[1]?.suggestion?.fieldKey, "property.area");
  assert.equal(items[1]?.unit, "м²");
  assert.equal(items[2]?.isUnitCell, true);
  assert.deepEqual(buildDocxPassportSuggestedMappings(items, { scope: "LOT", subjectId: "lot-1" }), [
    { locator: "table[1]/row[0]/cell[1]", fieldKey: "property.area", scope: "LOT", subjectId: "lot-1", unit: "м²" },
  ]);
});

test("does not infer a three-cell row when its trailing unit is unknown", async () => {
  const { buildDocxPassportMappingItems } =
    await import("../src/integrations/property-collector/docx-passport-mapping.js");
  const items = buildDocxPassportMappingItems([{
    kind: "TABLE",
    locator: "table[2]",
    rows: [{
      rowIndex: 0,
      cells: [
        { rowIndex: 0, cellIndex: 0, text: "Общая площадь", locator: "table[2]/row[0]/cell[0]" },
        { rowIndex: 0, cellIndex: 1, text: "68,4", locator: "table[2]/row[0]/cell[1]" },
        { rowIndex: 0, cellIndex: 2, text: "условных единиц", locator: "table[2]/row[0]/cell[2]" },
      ],
    }],
  }]);
  assert.equal(items[0]?.isLabelCell, false);
  assert.equal(items[1]?.suggestion, undefined);
  assert.equal(items[2]?.isUnitCell, undefined);
});


test("suggests exact inline paragraph label/value pairs and leaves partial labels unmapped", () => {
  const items = buildDocxPassportMappingItems([
    { kind: "PARAGRAPH", locator: "paragraph[1]", text: "Площадь квартиры: 42,6 м²" },
    { kind: "PARAGRAPH", locator: "paragraph[2]", text: "Площадь кухни: 12,4 м²" },
    { kind: "PARAGRAPH", locator: "paragraph[3]", text: "Стоимость квартиры：6 500 000 руб." },
  ]);

  assert.equal(items[0]?.text, "42,6 м²");
  assert.equal(items[0]?.context, "Площадь квартиры");
  assert.deepEqual(items[0]?.suggestion, {
    scope: "LOT",
    fieldKey: "property.area",
    label: "Площадь квартиры",
  });
  assert.equal(items[1]?.text, "Площадь кухни: 12,4 м²");
  assert.equal(items[1]?.suggestion, undefined);
  assert.equal(items[2]?.text, "6 500 000 руб.");
  assert.equal(items[2]?.suggestion?.fieldKey, "property.price");
});


test("maps three-cell source-status rows and keeps status as context", () => {
  const items = buildDocxPassportMappingItems([{
    kind: "TABLE",
    locator: "table-status",
    rows: [
      {
        rowIndex: 0,
        cells: [
          { rowIndex: 0, cellIndex: 0, text: "Название проекта", locator: "table-status/row[0]/cell[0]" },
          { rowIndex: 0, cellIndex: 1, text: "ЖК «Северный парк»", locator: "table-status/row[0]/cell[1]" },
          { rowIndex: 0, cellIndex: 2, text: "Подтверждено в проектном документе", locator: "table-status/row[0]/cell[2]" },
        ],
      },
      {
        rowIndex: 1,
        cells: [
          { rowIndex: 1, cellIndex: 0, text: "Застройщик", locator: "table-status/row[1]/cell[0]" },
          { rowIndex: 1, cellIndex: 1, text: "ООО СЗ «Вектор»", locator: "table-status/row[1]/cell[1]" },
          { rowIndex: 1, cellIndex: 2, text: "РАСХОЖДЕНИЕ — требуется сверка", locator: "table-status/row[1]/cell[2]" },
        ],
      },
    ],
  }]);

  assert.equal(items[0]?.isLabelCell, true);
  assert.equal(items[1]?.suggestion?.fieldKey, "property.name");
  assert.equal(items[1]?.statusContext, "Подтверждено в проектном документе");
  assert.equal(items[2]?.isStatusCell, true);
  assert.equal(items[4]?.suggestion?.fieldKey, "property.developer");
  assert.equal(items[4]?.statusContext, "РАСХОЖДЕНИЕ — требуется сверка");
  assert.equal(items[5]?.isStatusCell, true);

  const mappings = buildDocxPassportSuggestedMappings(items, { scope: "COMPLEX", subjectId: "complex-synthetic" });
  assert.deepEqual(mappings.map((item) => item.fieldKey), ["property.name", "property.developer"]);
});

test("does not bulk-assign repeated fields from a multi-lot document to one selected lot", () => {
  const items = buildDocxPassportMappingItems([{
    kind: "TABLE",
    locator: "table-multi-lot",
    rows: [
      { rowIndex: 0, cells: [
        { rowIndex: 0, cellIndex: 0, text: "Площадь квартиры", locator: "table-multi-lot/row[0]/cell[0]" },
        { rowIndex: 0, cellIndex: 1, text: "42,6", locator: "table-multi-lot/row[0]/cell[1]" },
      ] },
      { rowIndex: 1, cells: [
        { rowIndex: 1, cellIndex: 0, text: "Общая площадь", locator: "table-multi-lot/row[1]/cell[0]" },
        { rowIndex: 1, cellIndex: 1, text: "68,4", locator: "table-multi-lot/row[1]/cell[1]" },
      ] },
      { rowIndex: 2, cells: [
        { rowIndex: 2, cellIndex: 0, text: "Застройщик", locator: "table-multi-lot/row[2]/cell[0]" },
        { rowIndex: 2, cellIndex: 1, text: "Девелопер", locator: "table-multi-lot/row[2]/cell[1]" },
      ] },
    ],
  }]);
  assert.deepEqual(buildDocxPassportSuggestedMappings(items, { scope: "LOT", subjectId: "lot-101" }), []);
  assert.deepEqual(buildDocxPassportSuggestedMappings(items, { scope: "COMPLEX", subjectId: "complex-1" }), [
    { locator: "table-multi-lot/row[2]/cell[1]", fieldKey: "property.developer", scope: "COMPLEX", subjectId: "complex-1" },
  ]);
});

test("auto-maps only unique exact complex-level DOCX fields to the single complex subject", () => {
  const items = buildDocxPassportMappingItems([
    { kind: "PARAGRAPH", locator: "paragraph[0]", text: "Название ЖК: Речной квартал" },
    { kind: "PARAGRAPH", locator: "paragraph[1]", text: "Застройщик: ООО Девелопер" },
    { kind: "PARAGRAPH", locator: "paragraph[2]", text: "Корпус: 2" },
    { kind: "PARAGRAPH", locator: "paragraph[3]", text: "Площадь квартиры: 61,4 м²" },
    { kind: "PARAGRAPH", locator: "paragraph[4]", text: "Застройщик: ООО Другой девелопер" },
  ]);
  assert.deepEqual(buildDocxPassportComplexAutoMappings(items, "complex-1"), [
    { locator: "paragraph[0]", fieldKey: "property.name", scope: "COMPLEX", subjectId: "complex-1" },
  ]);
  assert.deepEqual(buildDocxPassportComplexAutoMappings(items, ""), []);
});
