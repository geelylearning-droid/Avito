import assert from "node:assert/strict";
import test from "node:test";
import { buildNewBuildBatchCsvExport } from "../src/application/content/newbuild-batch-csv-export.js";

const ready = {
  id: "version-1",
  title: "Квартира 48 м²",
  description: "Отдельная спальня.\\nПодробная презентация ЖК — в чате.",
  angle: "FACT_FIRST",
  complianceStatus: "READY",
  displayedCharacteristics: ["48 м²", "2 комнаты"],
  newBuildAcceptance: { status: "READY" },
};

test("batch CSV exports every generated primary draft regardless of editorial status", () => {
  const result = buildNewBuildBatchCsvExport({
    complexName: "ЖК Северный парк",
    passportVersion: 7,
    lots: [
      { lotId: "lot-1", status: "GENERATED", buildingName: "Корпус 1", unitReference: "101", primaryVariant: ready },
      { lotId: "lot-2", status: "GENERATED", primaryVariant: { ...ready, id: "version-2", complianceStatus: "REVIEW", newBuildAcceptance: { status: "BLOCKED" } } },
      { lotId: "lot-3", status: "BLOCKED", primaryVariant: ready },
      { lotId: "lot-4", status: "GENERATED", primaryVariant: { ...ready, id: "version-4", description: " " } },
      { lotId: "lot-5", status: "GENERATED", primaryVariant: { ...ready, id: "version-5", newBuildAcceptance: { status: "NOT_READY" } } },
    ],
  });

  assert.equal(result.exportedCount, 3);
  assert.equal(result.excludedCount, 2);
  assert.ok(result.csv.startsWith("\\uFEFF"));
  assert.ok(result.csv.includes('"ЖК Северный парк";"7";"Корпус 1";"101";"lot-1"'));
  assert.ok(result.csv.includes('"Отдельная спальня.\\nПодробная презентация ЖК — в чате."'));
  assert.ok(result.csv.includes('"DRAFT";"BLOCKED"'));
  assert.ok(result.csv.includes('"DRAFT";"NOT_READY"'));
  assert.ok(!result.csv.includes("version-3"));
  assert.ok(!result.csv.includes("version-4"));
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

  assert.equal(result.exportedCount, 1);
  assert.ok(result.csv.includes('"ЖК; =1+1"'));
  assert.ok(result.csv.includes('"\'=HYPERLINK(""https://example.com"")"'));
});

test("batch CSV with no generated primary drafts returns a header-only file and exact exclusion count", () => {
  const result = buildNewBuildBatchCsvExport({
    complexName: "ЖК",
    passportVersion: 2,
    lots: [{ lotId: "lot-1", status: "PENDING" }],
  });

  assert.equal(result.exportedCount, 0);
  assert.equal(result.excludedCount, 1);
  assert.equal(result.csv.split("\\r\\n").length, 2);
});
