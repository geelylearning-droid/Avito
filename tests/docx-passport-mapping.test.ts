import assert from "node:assert/strict";
import test from "node:test";
import type { EditableDocumentBlock } from "../src/integrations/property-collector/docx-document-extractor.js";
import { buildDocxPassportMappingItems } from "../src/integrations/property-collector/docx-passport-mapping.js";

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
  assert.equal(items[0].isLabelCell, true);
  assert.equal(items[1].suggestion, undefined);
  assert.equal(items[1].context, "Площадь кухни");
  assert.equal(items[2].isLabelCell, true);
  assert.equal(items[3].suggestion, undefined);
  assert.equal(items[3].context, "Комментарий менеджера");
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
  assert.equal(items[0].text, "Цена");
  assert.equal(items[0].isLabelCell, false);
  assert.equal(items[0].context, undefined);
  assert.equal(items[0].suggestion, undefined);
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
