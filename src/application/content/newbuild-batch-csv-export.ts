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


export interface PersistedNewBuildBatchExportCheckpoint {
  lotId: string;
  status: NewBuildBatchExportLot["status"];
  contentVersionIds: readonly string[];
}

export interface PersistedNewBuildBatchExportContentVersion {
  id: string;
  title: string;
  description: string;
  angle?: string;
  complianceStatus: string;
  displayedCharacteristics?: readonly string[];
  newBuildAcceptance?: { status?: string };
}

export interface PersistedNewBuildBatchExportPassport {
  complex: { name: string };
  buildings: readonly { id: string; name?: string }[];
  lots: readonly { id: string; buildingId?: string; unitReference?: string }[];
}

/**
 * Maps persisted batch checkpoints, content versions and passport entities into
 * the exact CSV export contract used by the HTTP route. The first content
 * version is the persisted primary draft; editorial state remains metadata.
 */
export function buildNewBuildBatchCsvExportFromPersisted(input: {
  passport: PersistedNewBuildBatchExportPassport;
  passportVersion: number;
  checkpoints: readonly PersistedNewBuildBatchExportCheckpoint[];
  contentVersions: readonly PersistedNewBuildBatchExportContentVersion[];
}): NewBuildBatchCsvExportResult {
  const versionsById = new Map(input.contentVersions.map((item) => [item.id, item]));
  const buildingsById = new Map(input.passport.buildings.map((item) => [item.id, item]));
  const lotsById = new Map(input.passport.lots.map((item) => [item.id, item]));
  const lots = input.checkpoints.map((checkpoint): NewBuildBatchExportLot => {
    const lot = lotsById.get(checkpoint.lotId);
    const building = lot?.buildingId ? buildingsById.get(lot.buildingId) : undefined;
    const primaryId = checkpoint.contentVersionIds[0];
    const primary = primaryId ? versionsById.get(primaryId) : undefined;
    return {
      lotId: checkpoint.lotId,
      status: checkpoint.status,
      ...(building?.name ? { buildingName: building.name } : {}),
      ...(lot?.unitReference ? { unitReference: lot.unitReference } : {}),
      ...(primary ? {
        primaryVariant: {
          id: primary.id,
          title: primary.title,
          description: primary.description,
          angle: primary.angle,
          complianceStatus: primary.complianceStatus,
          displayedCharacteristics: primary.displayedCharacteristics ?? [],
          ...(primary.newBuildAcceptance ? {
            newBuildAcceptance: { status: primary.newBuildAcceptance.status },
          } : {}),
        },
      } : {}),
    };
  });
  return buildNewBuildBatchCsvExport({
    complexName: input.passport.complex.name,
    passportVersion: input.passportVersion,
    lots,
  });
}
