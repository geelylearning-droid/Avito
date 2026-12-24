import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const server = readFileSync(new URL("../scripts/content-studio-server.ts", import.meta.url), "utf8");
const store = readFileSync(new URL("../src/infrastructure/db/postgres-property-passport-store.ts", import.meta.url), "utf8");
const migration = readFileSync(new URL("../migrations/0065_property_passport_csv_inventory_artifacts.sql", import.meta.url), "utf8");
const xlsxMigration = readFileSync(new URL("../migrations/0066_property_passport_xlsx_inventory_artifacts.sql", import.meta.url), "utf8");
const originalUploadMigration = readFileSync(new URL("../migrations/0056_property_passport_upload_artifacts.sql", import.meta.url), "utf8");

test("CSV/XLSX inventory import endpoint is behind authentication and requires an exact passport version", () => {
  const authGate = server.indexOf("if (authConfigured && !isValidBasicAuth");
  const route = server.indexOf("const passportInventoryCsvMatch");
  const end = server.indexOf("const passportMapMatch", route);
  const body = server.slice(route, end);
  assert.ok(route > authGate);
  assert.ok(body.includes("raw.expectedVersion"));
  assert.ok(body.includes("latest.version !== Number(raw.expectedVersion)"));
  assert.ok(body.includes('sendJson(res, 409'));
  assert.ok(body.includes("importApartmentInventoryCsv"));
  assert.ok(body.includes("importApartmentInventoryXlsx"));
  assert.ok(body.includes("store.saveVersion"));
  assert.ok(body.includes("rawArtifacts: [{ artifactId: result.artifactId, content: bytes"));
  assert.ok(body.includes("result.errors"));
  assert.ok(body.includes("changedLotIds: result.changedLotIds"));
  assert.ok(body.includes("unchangedLotIds: result.unchangedLotIds"));
  assert.ok(body.includes("unchangedLots: result.unchangedLots"));
});

test("passport artifact store verifies and persists immutable CSV and XLSX bytes", () => {
  assert.ok(store.includes('artifact.mediaType === "text/csv"'));
  assert.ok(store.includes('artifact.mediaType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"'));
  assert.ok(store.includes('item.mediaType === "text/csv"'));
  assert.ok(store.includes('expectedExtension = isDocx ? ".docx" : isXlsx ? ".xlsx" : ".csv"'));
  assert.ok(store.includes("item.bytes,"));
  assert.ok(migration.includes("'text/csv'"));
  assert.ok(xlsxMigration.includes("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"));
  assert.ok(originalUploadMigration.includes("reject_property_passport_mutation"), "the original upload table remains immutable");
});

test("inventory import UI exposes CSV/XLSX upload and warns that rows do not prove agency rights", () => {
  assert.ok(server.includes('id="passport-inventory-csv-file"'));
  assert.ok(server.includes('id="passport-inventory-csv-import"'));
  assert.ok(server.includes('accept=".csv,.xlsx'));
  assert.ok(server.includes("не подтверждает право агентства на продажу"));
  assert.ok(server.includes("подтверждены владельцем загрузки"));
  assert.ok(server.includes("автор, дата и исходные ячейки сохраняются"));
  assert.ok(server.includes("Квартиры с изменениями:"));
  assert.ok(server.includes("data.changedLotIds"));
  assert.ok(server.includes("data.unchangedLots"));
  assert.ok(server.includes("data-generate-changed-lots"));
  assert.ok(server.includes("await passportGenerateBatch(changedIds)"));
  assert.ok(server.includes("passportPendingChangedLotIdsVersion=data.version.version"));
  assert.ok(server.includes("passportWorkspaceState.version!==passportPendingChangedLotIdsVersion"));
  assert.ok(server.includes("window.localStorage.setItem"));
  assert.ok(server.includes("window.localStorage.getItem"));
  assert.ok(server.includes("passportRestorePendingChangedLots(passportId,data.version.version,data.passport.lots||[])"), "the exact changed-lot selection is restored when a passport is reopened");
  assert.ok(server.includes("passportPersistPendingChangedLots();"));
  assert.ok(server.includes("passportClearPendingChangedLots(requestedPassportId)"), "completed selective generation clears the durable selection");
  assert.ok(server.includes("passportPersistLastBatch(batchId,requestedPassportId,expectedPassportVersion)"), "the current batch reference survives page reloads");
  assert.ok(server.includes("await passportRestoreLastBatch(passportId,data.version.version)"), "reopening the exact passport version restores its saved batch results");
  assert.ok(server.includes("await passportRestoreLastBatch(passportId,data.version.version);\n return data.version.version"), "opening a passport from listing history also restores its last batch");
  assert.ok(server.includes("data-batch-refresh"), "restored batch results can be refreshed without starting a new generation");
  assert.ok(server.includes('fetch("/api/property-passport/batch-draft/"+encodeURIComponent(saved.batchId)'), "restoration verifies the persisted batch against the server before displaying it");
  assert.ok(server.includes("const restoredChangedIds=passportRestorePendingChangedLots(passportId,passportWorkspaceState.version,passportWorkspaceState.passport?.lots||[])"), "duplicate imports recover a still-valid saved selection");
  assert.ok(server.includes("if(passportPendingChangedLotIdsPassportId===passportId&&passportPendingChangedLotIdsVersion===expectedVersion){passportPendingChangedLotIdsVersion=data.version.version;passportPersistPendingChangedLots();}"), "approval advances and persists the selection token only for the exact imported passport version");
  assert.ok(server.includes("Array.isArray(lotIdsOverride)"));
  assert.ok(server.includes("selectedLotIds=Array.isArray(lotIdsOverride)"));
  assert.ok(server.includes("Введите публичную ссылку на страницу ЖК или проекта."));
  assert.ok(!server.includes("Все импортированные факты имеют статус «кандидат»"));
  assert.ok(server.includes("/inventory-file"));
});
