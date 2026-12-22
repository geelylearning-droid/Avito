export interface NewBuildBatchExportVariant {
  id: string;
  title: string;
  description: string;
  angle?: string;
  complianceStatus: string;
  displayedCharacteristics: readonly string[];
  newBuildAcceptance?: { status?: string };
}

export interface NewBuildBatchExportLot {
  lotId: string;
  status: "PENDING" | "RUNNING" | "GENERATED" | "BLOCKED" | "FAILED";
  buildingName?: string;
  unitReference?: string;
  primaryVariant?: NewBuildBatchExportVariant;
}

export interface NewBuildBatchCsvExportInput {
  complexName: string;
  passportVersion: number;
  lots: readonly NewBuildBatchExportLot[];
}

export interface NewBuildBatchCsvExportResult {
  csv: string;
  exportedCount: number;
  excludedCount: number;
}

function csvCell(value: unknown): string {
  let text = value == null ? "" : String(value);
  // Prevent spreadsheet formula execution when a CSV is opened in Excel/Sheets.
  if (/^[\u0000-\u0020]*[=+@-]/u.test(text)) text = "'" + text;
  return '"' + text.replace(/"/gu, '""') + '"';
}

/**
 * Exports the primary persisted draft for each successfully generated lot.
 * Editorial acceptance and compliance diagnostics are included as metadata,
 * never used as permission to withhold the owner's draft from export.
 */
export function buildNewBuildBatchCsvExport(
  input: NewBuildBatchCsvExportInput,
): NewBuildBatchCsvExportResult {
  const exportableLots = input.lots.filter((lot) => {
    const variant = lot.primaryVariant;
    return lot.status === "GENERATED" &&
      variant !== undefined &&
      Boolean(variant.title.trim()) &&
      Boolean(variant.description.trim());
  });

  const rows: unknown[][] = [[
    "ЖК",
    "Версия паспорта",
    "Корпус",
    "Квартира",
    "ID квартиры",
    "Заголовок",
    "Описание",
    "Характеристики для Avito",
    "Угол",
    "ID версии текста",
    "Статус материала",
    "Статус редакторской проверки",
  ]];

  for (const lot of exportableLots) {
    const variant = lot.primaryVariant!;
    rows.push([
      input.complexName,
      input.passportVersion,
      lot.buildingName ?? "",
      lot.unitReference ?? lot.lotId,
      lot.lotId,
      variant.title,
      variant.description,
      variant.displayedCharacteristics.join(" | "),
      variant.angle ?? "",
      variant.id,
      "DRAFT",
      variant.newBuildAcceptance?.status ?? variant.complianceStatus ?? "NOT_ASSESSED",
    ]);
  }

  return {
    csv: "\uFEFF" + rows.map((row) => row.map(csvCell).join(";")).join("\r\n") + "\r\n",
    exportedCount: exportableLots.length,
    excludedCount: input.lots.length - exportableLots.length,
  };
}
