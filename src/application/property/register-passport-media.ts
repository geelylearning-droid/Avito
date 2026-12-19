import {
  validatePropertyPassportDraft,
  type PassportMediaAsset,
  type PassportScope,
  type PropertyPassportVersion,
} from "../../domain/property-passport.js";

export interface RegisterPassportMediaInput {
  current: PropertyPassportVersion;
  artifactId: string;
  kind: PassportMediaAsset["kind"];
  subjectScope: PassportScope;
  subjectId: string;
  displayLabel: string;
  confirmRights: boolean;
  reviewerId: string;
  reviewedAt: string;
  createId: () => string;
}

/** Appends a DRAFT passport version that links an existing source artifact to an explicitly rights-confirmed media record. */
export function registerPassportMedia(input: RegisterPassportMediaInput): {
  version: PropertyPassportVersion;
  validation: ReturnType<typeof validatePropertyPassportDraft>;
} {
  const { current } = input;
  if (input.confirmRights !== true) throw new Error("Менеджер должен явно подтвердить права на использование материала.");
  if (!input.reviewerId.trim() || !Number.isFinite(Date.parse(input.reviewedAt))) {
    throw new Error("Не удалось подтвердить автора и время решения о правах.");
  }
  const label = input.displayLabel.trim();
  if (!label || label.length > 200) throw new Error("Укажите понятное название материала (до 200 символов).");
  const artifact = current.snapshot.artifacts.find((item) => item.id === input.artifactId);
  if (!artifact) throw new Error("Выбранный файл отсутствует в текущей версии паспорта.");
  if (!current.snapshot.sources.some((source) => source.id === artifact.sourceId)) {
    throw new Error("У выбранного файла отсутствует зарегистрированный источник.");
  }
  const subjectExists = input.subjectScope === "COMPLEX"
    ? current.snapshot.complex.id === input.subjectId
    : input.subjectScope === "BUILDING"
      ? current.snapshot.buildings.some((item) => item.id === input.subjectId)
      : current.snapshot.lots.some((item) => item.id === input.subjectId);
  if (!subjectExists) throw new Error("Материал должен быть привязан к существующему ЖК, корпусу или квартире.");
  const mediaType = artifact.mediaType.toLowerCase();
  const compatible =
    input.kind === "PRESENTATION" ? /pdf|presentation|powerpoint/.test(mediaType) :
    input.kind === "VIDEO" ? mediaType.startsWith("video/") :
    input.kind === "UNIT_PLAN" || input.kind === "MASTER_PLAN" || input.kind === "REAL_PHOTO" ||
      input.kind === "VISUALIZATION" || input.kind === "CONSTRUCTION_PROGRESS"
      ? mediaType.startsWith("image/") || /pdf/.test(mediaType) || (input.kind === "CONSTRUCTION_PROGRESS" && mediaType.startsWith("video/"))
      : true;
  if (!compatible) throw new Error("Тип файла не соответствует выбранному типу материала.");
  const media: PassportMediaAsset = {
    id: input.createId(),
    subjectScope: input.subjectScope,
    subjectId: input.subjectId,
    kind: input.kind,
    sourceId: artifact.sourceId,
    artifactId: artifact.id,
    rightsStatus: "CONFIRMED",
    rightsConfirmedBy: input.reviewerId,
    rightsConfirmedAt: input.reviewedAt,
    capturedAt: artifact.capturedAt,
    displayLabel: label,
  };
  const snapshot = {
    ...current.snapshot,
    media: [...current.snapshot.media, media],
  };
  const validation = validatePropertyPassportDraft(snapshot as never, input.reviewedAt);
  if (validation.status === "BLOCKED") {
    throw new Error("Материал не прошёл проверку паспорта: " + validation.issues.map((issue) => issue.message).join(" "));
  }
  const version: PropertyPassportVersion = {
    id: input.createId(),
    passportId: current.passportId,
    version: current.version + 1,
    status: "DRAFT",
    snapshot,
    createdAt: input.reviewedAt,
    createdBy: input.reviewerId,
  };
  return { version, validation };
}
