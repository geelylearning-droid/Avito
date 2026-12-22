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
  readyCount: number;
  excludedCount: number;
}

function csvCell(value: unknown): string {
  let text = value == null ? "" : String(value);
  // Prevent spreadsheet formula execution when a CSV is opened in Excel/Sheets.
  if (/^[\u0000-\u0020]*[=+@-]/u.test(text)) text = "'" + text;
  return '"' + text.replace(/"/gu, '""') + '"';
}

/**
 * Exports only the primary listing for each lot when the persisted new-build
 * acceptance report explicitly marks it READY. Drafts that need review remain
 * in Content Studio and are counted as excluded rather than silently exported.
 */
export function buildNewBuildBatchCsvExport(
  input: NewBuildBatchCsvExportInput,
): NewBuildBatchCsvExportResult {
  const readyLots = input.lots.filter((lot) => {
    const variant = lot.primaryVariant;
    return lot.status === "GENERATED" &&
      variant?.newBuildAcceptance?.status === "READY" &&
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
    "Статус готовности",
    "Редакторский статус",
  ]];

  for (const lot of readyLots) {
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
      "READY",
      variant.complianceStatus,
    ]);
  }

  return {
    csv: "\uFEFF" + rows.map((row) => row.map(csvCell).join(";")).join("\r\n") + "\r\n",
    readyCount: readyLots.length,
    excludedCount: input.lots.length - readyLots.length,
  };
}
