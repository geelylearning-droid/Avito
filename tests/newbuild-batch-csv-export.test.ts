import assert from "node:assert/strict";
import test from "node:test";
import { buildNewBuildBatchCsvExport } from "../src/application/content/newbuild-batch-csv-export.js";

const ready = {
  id: "version-1",
  title: "Квартира 48 м²",
  description: "Отдельная спальня.\nПодробная презентация ЖК — в чате.",
  angle: "FACT_FIRST",
  complianceStatus: "READY",
  displayedCharacteristics: ["48 м²", "2 комнаты"],
  newBuildAcceptance: { status: "READY" },
};

test("batch CSV exports one READY primary listing per lot and excludes blocked or incomplete drafts", () => {
  const result = buildNewBuildBatchCsvExport({
    complexName: "ЖК Северный парк",
    passportVersion: 7,
    lots: [
      { lotId: "lot-1", status: "GENERATED", buildingName: "Корпус 1", unitReference: "101", primaryVariant: ready },
      { lotId: "lot-2", status: "GENERATED", primaryVariant: { ...ready, id: "version-2", newBuildAcceptance: { status: "BLOCKED" } } },
      { lotId: "lot-3", status: "BLOCKED", primaryVariant: ready },
      { lotId: "lot-4", status: "GENERATED", primaryVariant: { ...ready, id: "version-4", description: " " } },
    ],
  });

  assert.equal(result.readyCount, 1);
  assert.equal(result.excludedCount, 3);
  assert.ok(result.csv.startsWith("\uFEFF"));
  assert.ok(result.csv.includes('"ЖК Северный парк";"7";"Корпус 1";"101";"lot-1"'));
  assert.ok(result.csv.includes('"Отдельная спальня.\nПодробная презентация ЖК — в чате."'));
  assert.ok(!result.csv.includes("version-2"));
  assert.ok(!result.csv.includes("version-3"));
});

test("batch CSV quotes cells and neutralizes spreadsheet formulas", () => {
  const result = buildNewBuildBatchCsvExport({
    complexName: "ЖК; =1+1",
    passportVersion: 1,
    lots: [{
      lotId: "lot-1",
      status: "GENERATED",
      primaryVariant: { ...ready, title: '=HYPERLINK("https://example.com")' },
    }],
  });

  assert.equal(result.readyCount, 1);
  assert.ok(result.csv.includes('"ЖК; =1+1"'));
  assert.ok(result.csv.includes('"\'=HYPERLINK(""https://example.com"")"'));
});

test("batch CSV with no READY primary listings returns a header-only file and exact exclusion count", () => {
  const result = buildNewBuildBatchCsvExport({
    complexName: "ЖК",
    passportVersion: 2,
    lots: [{ lotId: "lot-1", status: "PENDING" }],
  });

  assert.equal(result.readyCount, 0);
  assert.equal(result.excludedCount, 1);
  assert.equal(result.csv.split("\r\n").length, 3);
});
