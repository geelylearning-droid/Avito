import { evaluatePassportFactPolicies } from "./passport-fact-policy.js";

export type PassportScope = "COMPLEX" | "BUILDING" | "LOT";
export type PropertyPassportSchemaVersion = "1.0" | "1.1";
export type EvidenceClass = "A" | "B" | "C" | "D" | "E";
export type PassportFactStatus =
  | "CANDIDATE"
  | "VERIFIED"
  | "OPERATOR_CONFIRMED"
  | "CONFLICTED"
  | "STALE"
  | "REJECTED"
  | "UNKNOWN";
export type PassportSourceKind =
  | "DEVELOPER_WEBSITE"
  | "PROJECT_DOCUMENT"
  | "AUTHORIZED_INVENTORY"
  | "OPERATOR"
  | "MAP_PROVIDER"
  | "SECONDARY";
export type PassportSourceAuthority =
  | "OFFICIAL_PROJECT_DOCUMENT"
  | "OFFICIAL_DEVELOPER"
  | "AUTHORIZED_INVENTORY"
  | "OPERATOR_CONFIRMATION"
  | "MAP_PROVIDER"
  | "SECONDARY"
  | "HYPOTHESIS";
export type EvidenceLocatorKind =
  | "JSON_PATH"
  | "CSS_SELECTOR"
  | "TEXT_EXCERPT"
  | "PDF_PAGE"
  | "TABLE_CELL"
  | "MANUAL_CONFIRMATION";
export type FactExtractionMethod =
  | "STRUCTURED_DATA"
  | "FIELD_MAPPING"
  | "DOCUMENT_PARSE"
  | "OCR"
  | "LLM_ASSISTED"
  | "MANUAL";

export interface PassportSource {
  id: string;
  kind: PassportSourceKind;
  authority: PassportSourceAuthority;
  evidenceClass: EvidenceClass;
  title: string;
  url?: string;
  accessStatus: "ALLOWED" | "RESTRICTED" | "UNKNOWN";
  registeredAt: string;
}

export interface PassportSourceArtifact {
  id: string;
  sourceId: string;
  /** Public source URL or internal artifact storage reference; exactly one is required. */
  url?: string;
  storageRef?: string;
  mediaType: string;
  sha256: string;
  byteSize: number;
  capturedAt: string;
}

export interface PassportEvidence {
  id: string;
  sourceId: string;
  artifactId?: string;
  locatorKind: EvidenceLocatorKind;
  locator: string;
  excerpt?: string;
}

export interface PassportFactObservation {
  id: string;
  factKey: string;
  scope: PassportScope;
  subjectId: string;
  /** UNKNOWN observations may omit values; null is normalized to an absent value. */
  rawValue?: string | number | boolean | null;
  normalizedValue?: string | number | boolean | null;
  unit?: string;
  sourceId: string;
  evidenceId: string;
  status: PassportFactStatus;
  extractionMethod: FactExtractionMethod;
  confidence: number;
  observedAt: string;
  effectiveAt?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  /** Manager rationale for a rejection or correction; retained in immutable passport snapshots. */
  reviewRationale?: string;
  /** Explicit source recheck, separate from extraction time and review approval. */
  checkedAt?: string;
  checkedBy?: string;
  checkEvidenceId?: string;
}

export interface PassportFactApplicability {
  id: string;
  factId: string;
  targetScope: "BUILDING" | "LOT";
  /** Explicit finite set; no implicit "all current and future children" wildcard. */
  targetSubjectIds: readonly string[];
  evidenceId: string;
  rationale: string;
  reviewedBy: string;
  reviewedAt: string;
  effectiveAt?: string;
  expiresAt?: string;
}

export function isPassportFactApplicabilityCurrent(
  applicability: PassportFactApplicability,
  asOf = new Date().toISOString(),
): boolean {
  const reference = Date.parse(asOf);
  const effective = applicability.effectiveAt ? Date.parse(applicability.effectiveAt) : Number.NEGATIVE_INFINITY;
  const expires = applicability.expiresAt ? Date.parse(applicability.expiresAt) : Number.POSITIVE_INFINITY;
  return Number.isFinite(reference) &&
    (applicability.effectiveAt === undefined || Number.isFinite(effective)) &&
    (applicability.expiresAt === undefined || Number.isFinite(expires)) &&
    reference >= effective && reference < expires;
}

export interface ComplexPassportSubject {
  id: string;
  name: string;
  city: string;
}

export interface BuildingPassportSubject {
  id: string;
  complexId: string;
  name: string;
}

export interface LotPassportSubject {
  id: string;
  buildingId: string;
  unitReference: string;
}

export interface PassportMediaAsset {
  id: string;
  subjectScope: PassportScope;
  subjectId: string;
  kind:
    | "UNIT_PLAN"
    | "MASTER_PLAN"
    | "REAL_PHOTO"
    | "VISUALIZATION"
    | "CONSTRUCTION_PROGRESS"
    | "VIDEO"
    | "PRESENTATION"
    | "DOCUMENT"
    | "OTHER";
  sourceId: string;
  artifactId?: string;
  rightsStatus: "CONFIRMED" | "PENDING" | "DENIED" | "UNKNOWN";
  /** Operator attestation for the rights declaration; optional only for legacy snapshots. */
  rightsConfirmedBy?: string;
  rightsConfirmedAt?: string;
  capturedAt?: string;
  displayLabel?: string;
  /** Optional owner-selected buyer offer. Attaching the exact asset is the declaration; no separate approval/SLA workflow is required. */
  leadMagnet?: {
    deliverableSummary: string;
    /** Legacy optional metadata retained when reading older passport snapshots. */
    ownerId?: string;
    approvalStatus?: "APPROVED" | "PENDING" | "REJECTED";
    approvedBy?: string;
    approvedAt?: string;
    validUntil?: string;
    deliveryChannels?: readonly ("AVITO_CHAT" | "EMAIL" | "OTHER")[];
    sla?: {
      duration: string;
      confirmedBy: string;
      confirmedAt: string;
      processRef: string;
    };
  };
}

export interface PropertyPassportDraft {
  schemaVersion: PropertyPassportSchemaVersion;
  passportId: string;
  createdAt: string;
  complex: ComplexPassportSubject;
  buildings: readonly BuildingPassportSubject[];
  lots: readonly LotPassportSubject[];
  sources: readonly PassportSource[];
  artifacts: readonly PassportSourceArtifact[];
  evidence: readonly PassportEvidence[];
  facts: readonly PassportFactObservation[];
  /** Optional for legacy 1.0 snapshots; 1.1 producers should emit an explicit array. */
  applicability?: readonly PassportFactApplicability[];
  media: readonly PassportMediaAsset[];
}

export type DeepReadonly<T> =
  T extends string | number | boolean | null | undefined ? T
    : T extends readonly (infer U)[] ? readonly DeepReadonly<U>[]
      : { readonly [K in keyof T]: DeepReadonly<T[K]> };

export interface PropertyPassportVersion {
  readonly id: string;
  readonly passportId: string;
  readonly version: number;
  readonly status: "DRAFT" | "APPROVED" | "SUPERSEDED";
  readonly snapshot: DeepReadonly<PropertyPassportDraft>;
  readonly createdAt: string;
  readonly createdBy: string;
  readonly approvedBy?: string;
  readonly approvedAt?: string;
}

export interface PassportValidationIssue {
  code: string;
  severity: "REVIEW" | "BLOCK";
  message: string;
  subjectId?: string;
  recordId?: string;
}

export interface PassportValidationReport {
  status: "VALID" | "NEEDS_REVIEW" | "BLOCKED";
  issues: PassportValidationIssue[];
}

function isNonEmpty(value: string | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidDate(value: string | undefined): boolean {
  return value !== undefined && Number.isFinite(Date.parse(value));
}

function isValidPublicHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") &&
      !url.username && !url.password;
  } catch {
    return false;
  }
}

function addUniqueIds(
  records: readonly { id: string }[],
  collection: string,
  issues: PassportValidationIssue[],
): Set<string> {
  const ids = new Set<string>();
  for (const record of records) {
    if (!isNonEmpty(record.id)) {
      issues.push({
        code: `${collection}_id_missing`,
        severity: "BLOCK",
        message: `У записи ${collection} должен быть непустой ID.`,
      });
    } else if (ids.has(record.id)) {
      issues.push({
        code: `${collection}_id_duplicate`,
        severity: "BLOCK",
        message: `ID записи ${collection} повторяется.`,
        recordId: record.id,
      });
    }
    ids.add(record.id);
  }
  return ids;
}

export function validatePropertyPassportVersion(
  version: PropertyPassportVersion,
  asOf = new Date().toISOString(),
): PassportValidationReport {
  const issues: PassportValidationIssue[] = [];
  if (!isNonEmpty(version.id) || !isNonEmpty(version.passportId) ||
      !Number.isSafeInteger(version.version) || version.version < 1 ||
      !isNonEmpty(version.createdBy) || !isValidDate(version.createdAt)) {
    issues.push({
      code: "passport_version_metadata_invalid",
      severity: "BLOCK",
      message: "Версия паспорта должна иметь ID, номер от 1, автора и корректную дату создания.",
      recordId: version.id,
    });
  }
  if (version.snapshot.passportId !== version.passportId) {
    issues.push({
      code: "passport_version_identity_mismatch",
      severity: "BLOCK",
      message: "Снимок версии должен принадлежать тому же паспорту.",
      recordId: version.id,
    });
  }
  if ((version.status === "APPROVED" || version.status === "SUPERSEDED") &&
      (!isNonEmpty(version.approvedBy) || !isValidDate(version.approvedAt))) {
    issues.push({
      code: "passport_version_approval_missing",
      severity: "BLOCK",
      message: "У утверждённой или заменённой версии должны быть указаны проверяющий и дата утверждения.",
      recordId: version.id,
    });
  }
  const snapshotReport = validatePropertyPassportDraft(version.snapshot, asOf);
  issues.push(...snapshotReport.issues.map((issue) => ({
    ...issue,
    code: `snapshot_${issue.code}`,
    recordId: issue.recordId ?? version.id,
  })));
  const status = issues.some((issue) => issue.severity === "BLOCK")
    ? "BLOCKED"
    : issues.length > 0
      ? "NEEDS_REVIEW"
      : "VALID";
  return { status, issues };
}

export function validatePropertyPassportDraft(
  draft: PropertyPassportDraft,
  asOf = new Date().toISOString(),
): PassportValidationReport {
  const issues: PassportValidationIssue[] = [];
  if (draft.schemaVersion !== "1.0" && draft.schemaVersion !== "1.1") {
    issues.push({
      code: "schema_version_unsupported",
      severity: "BLOCK",
      message: "Версия паспорта не поддерживается этим валидатором.",
    });
  }
  if (!isNonEmpty(draft.passportId) || !isValidDate(draft.createdAt)) {
    issues.push({
      code: "passport_identity_invalid",
      severity: "BLOCK",
      message: "У паспорта должны быть ID и корректная дата создания.",
    });
  }
  if (!isNonEmpty(draft.complex.id) || !isNonEmpty(draft.complex.name) || !isNonEmpty(draft.complex.city)) {
    issues.push({
      code: "complex_identity_incomplete",
      severity: "BLOCK",
      message: "Для паспорта ЖК нужны ID, название и город.",
      subjectId: draft.complex.id,
    });
  }

  const buildingIds = addUniqueIds(draft.buildings, "building", issues);
  const lotIds = addUniqueIds(draft.lots, "lot", issues);
  const sourceIds = addUniqueIds(draft.sources, "source", issues);
  const artifactIds = addUniqueIds(draft.artifacts, "artifact", issues);
  const evidenceIds = addUniqueIds(draft.evidence, "evidence", issues);
  addUniqueIds(draft.facts, "fact_observation", issues);
  addUniqueIds(draft.applicability ?? [], "fact_applicability", issues);
  addUniqueIds(draft.media, "media", issues);

  for (const building of draft.buildings) {
    if (building.complexId !== draft.complex.id) {
      issues.push({
        code: "building_complex_link_invalid",
        severity: "BLOCK",
        message: "Корпус должен ссылаться на текущий ЖК паспорта.",
        subjectId: building.id,
      });
    }
    if (!isNonEmpty(building.name) || !isNonEmpty(building.complexId)) {
      issues.push({
        code: "building_identity_incomplete",
        severity: "BLOCK",
        message: "У корпуса должны быть название и ссылка на ЖК.",
        subjectId: building.id,
      });
    }
  }

  for (const lot of draft.lots) {
    if (!buildingIds.has(lot.buildingId)) {
      issues.push({
        code: "lot_building_link_missing",
        severity: "BLOCK",
        message: "Квартира должна ссылаться на существующий корпус.",
        subjectId: lot.id,
      });
    }
    if (!isNonEmpty(lot.unitReference)) {
      issues.push({
        code: "lot_reference_missing",
        severity: "BLOCK",
        message: "У квартиры должен быть стабильный идентификатор в корпусе.",
        subjectId: lot.id,
      });
    }
  }

  for (const source of draft.sources) {
    if (!isNonEmpty(source.title) || !isValidDate(source.registeredAt)) {
      issues.push({
        code: "source_metadata_invalid",
        severity: "BLOCK",
        message: "Источник должен иметь название и корректную дату регистрации.",
        recordId: source.id,
      });
    }
    if (source.kind !== "OPERATOR" && (!source.url || !isValidPublicHttpUrl(source.url))) {
      issues.push({
        code: "source_url_invalid",
        severity: "BLOCK",
        message: "Для внешнего источника нужен корректный публичный HTTP(S) URL.",
        recordId: source.id,
      });
    }
    if (source.accessStatus === "RESTRICTED") {
      issues.push({
        code: "source_access_restricted",
        severity: "REVIEW",
        message: "Источник ограничивает доступ; сбор данных с него не разрешён до проверки.",
        recordId: source.id,
      });
    }
  }

  for (const artifact of draft.artifacts) {
    if (!sourceIds.has(artifact.sourceId)) {
      issues.push({
        code: "artifact_source_missing",
        severity: "BLOCK",
        message: "Артефакт должен ссылаться на зарегистрированный источник.",
        recordId: artifact.id,
      });
    }
    const hasPublicUrl = typeof artifact.url === "string" && isValidPublicHttpUrl(artifact.url);
    const hasInternalRef = typeof artifact.storageRef === "string" && /^artifact:[A-Za-z0-9_-]{1,128}$/.test(artifact.storageRef);
    const locatorValid = Number(hasPublicUrl) + Number(hasInternalRef) === 1;
    const source = draft.sources.find((item) => item.id === artifact.sourceId);
    if (!locatorValid || (hasInternalRef && source?.kind !== "OPERATOR") ||
        !/^[a-f0-9]{64}$/i.test(artifact.sha256) ||
        !Number.isSafeInteger(artifact.byteSize) || artifact.byteSize < 0 ||
        !isValidDate(artifact.capturedAt) || !isNonEmpty(artifact.mediaType)) {
      issues.push({
        code: "artifact_metadata_invalid",
        severity: "BLOCK",
        message: "У артефакта должен быть ровно один корректный публичный URL или внутренний upload reference, корректные SHA-256, размер, тип и дата получения.",
        recordId: artifact.id,
      });
    }
  }

  for (const evidence of draft.evidence) {
    if (!sourceIds.has(evidence.sourceId)) {
      issues.push({
        code: "evidence_source_missing",
        severity: "BLOCK",
        message: "Доказательство должно ссылаться на зарегистрированный источник.",
        recordId: evidence.id,
      });
    }
    if (evidence.artifactId && !artifactIds.has(evidence.artifactId)) {
      issues.push({
        code: "evidence_artifact_missing",
        severity: "BLOCK",
        message: "Доказательство ссылается на отсутствующий артефакт.",
        recordId: evidence.id,
      });
    }
    if (!isNonEmpty(evidence.locator)) {
      issues.push({
        code: "evidence_locator_missing",
        severity: "BLOCK",
        message: "У доказательства должен быть точный локатор источника.",
        recordId: evidence.id,
      });
    }
  }

  const evidenceById = new Map(draft.evidence.map((item) => [item.id, item]));
  const validSubjects = new Map<PassportScope, Set<string>>([
    ["COMPLEX", new Set([draft.complex.id])],
    ["BUILDING", buildingIds],
    ["LOT", lotIds],
  ]);

  for (const fact of draft.facts) {
    if (!isNonEmpty(fact.factKey) || !validSubjects.get(fact.scope)?.has(fact.subjectId)) {
      issues.push({
        code: "fact_scope_or_subject_invalid",
        severity: "BLOCK",
        message: "Факт должен иметь ключ и ссылаться на существующий объект своего уровня.",
        subjectId: fact.subjectId,
        recordId: fact.id,
      });
    }
    if (!sourceIds.has(fact.sourceId)) {
      issues.push({
        code: "fact_source_missing",
        severity: "BLOCK",
        message: "Факт должен ссылаться на зарегистрированный источник.",
        subjectId: fact.subjectId,
        recordId: fact.id,
      });
    }
    const evidence = evidenceById.get(fact.evidenceId);
    if (!evidence || evidence.sourceId !== fact.sourceId) {
      issues.push({
        code: "fact_evidence_mismatch",
        severity: "BLOCK",
        message: "Доказательство факта должно существовать и принадлежать тому же источнику.",
        subjectId: fact.subjectId,
        recordId: fact.id,
      });
    }
    const hasRawValue = fact.rawValue !== undefined && fact.rawValue !== null;
    const hasNormalizedValue = fact.normalizedValue !== undefined && fact.normalizedValue !== null;
    if ((fact.status === "UNKNOWN" && hasNormalizedValue) ||
        (fact.status !== "UNKNOWN" && (!hasRawValue || !hasNormalizedValue))) {
      issues.push({
        code: "fact_value_state_invalid",
        severity: "BLOCK",
        message: fact.status === "UNKNOWN"
          ? "Неизвестный факт не должен содержать нормализованное значение."
          : "Для наблюдения с известным статусом нужны исходное и нормализованное значения; используйте UNKNOWN, если значение отсутствует.",
        subjectId: fact.subjectId,
        recordId: fact.id,
      });
    }
    if (!Number.isFinite(fact.confidence) || fact.confidence < 0 || fact.confidence > 1 ||
        !isValidDate(fact.observedAt) ||
        (fact.effectiveAt !== undefined && !isValidDate(fact.effectiveAt))) {
      issues.push({
        code: "fact_metadata_invalid",
        severity: "BLOCK",
        message: "У факта некорректны confidence или даты наблюдения/действия.",
        subjectId: fact.subjectId,
        recordId: fact.id,
      });
    }
    const checkFieldsPresent = [fact.checkedAt, fact.checkedBy, fact.checkEvidenceId]
      .filter((value) => value !== undefined).length;
    if (checkFieldsPresent !== 0 && checkFieldsPresent !== 3) {
      issues.push({
        code: "fact_recheck_attestation_incomplete",
        severity: "BLOCK",
        message: "Повторная проверка должна содержать дату, проверяющего и отдельное доказательство.",
        subjectId: fact.subjectId,
        recordId: fact.id,
      });
    }
    if (fact.checkedAt !== undefined) {
      const checkEvidence = evidenceById.get(fact.checkEvidenceId ?? "");
      if (!isValidDate(fact.checkedAt) || !isNonEmpty(fact.checkedBy) ||
          !checkEvidence || checkEvidence.sourceId !== fact.sourceId ||
          Date.parse(fact.checkedAt) < Date.parse(fact.observedAt)) {
        issues.push({
          code: "fact_recheck_attestation_invalid",
          severity: "BLOCK",
          message: "Повторная проверка должна ссылаться на корректное доказательство того же источника и не предшествовать первому наблюдению.",
          subjectId: fact.subjectId,
          recordId: fact.id,
        });
      }
    }
    if ((fact.status === "VERIFIED" || fact.status === "OPERATOR_CONFIRMED") &&
        (!isNonEmpty(fact.reviewedBy) || !isValidDate(fact.reviewedAt))) {
      issues.push({
        code: "fact_review_attestation_missing",
        severity: "BLOCK",
        message: "Подтверждённый факт должен содержать проверяющего и дату проверки.",
        subjectId: fact.subjectId,
        recordId: fact.id,
      });
    }
    if (fact.status === "CANDIDATE" || fact.status === "CONFLICTED" ||
        fact.status === "STALE" || fact.status === "UNKNOWN") {
      issues.push({
        code: `fact_${fact.status.toLowerCase()}_review`,
        severity: "REVIEW",
        message: "Факт требует проверки и не должен автоматически становиться рекламным утверждением.",
        subjectId: fact.subjectId,
        recordId: fact.id,
      });
    }
  }

  const factsById = new Map(draft.facts.map((fact) => [fact.id, fact]));
  const buildingById = new Map(draft.buildings.map((building) => [building.id, building]));
  const lotById = new Map(draft.lots.map((lot) => [lot.id, lot]));
  for (const applicability of draft.applicability ?? []) {
    const fact = factsById.get(applicability.factId);
    const evidence = evidenceById.get(applicability.evidenceId);
    const targets = applicability.targetSubjectIds;
    const targetIdsUnique = new Set(targets);
    const sourceScopeRank = fact?.scope === "COMPLEX" ? 0 : fact?.scope === "BUILDING" ? 1 : 2;
    const targetScopeRank = applicability.targetScope === "BUILDING" ? 1 : 2;
    if (!fact || sourceScopeRank >= targetScopeRank ||
        !evidence || evidence.sourceId !== fact.sourceId ||
        !isNonEmpty(applicability.rationale) ||
        !isNonEmpty(applicability.reviewedBy) || !isValidDate(applicability.reviewedAt) ||
        targets.length === 0 || targetIdsUnique.size !== targets.length ||
        (applicability.effectiveAt !== undefined && !isValidDate(applicability.effectiveAt)) ||
        (applicability.expiresAt !== undefined && !isValidDate(applicability.expiresAt)) ||
        (applicability.effectiveAt !== undefined && applicability.expiresAt !== undefined &&
          Date.parse(applicability.expiresAt) <= Date.parse(applicability.effectiveAt))) {
      issues.push({
        code: "fact_applicability_metadata_invalid",
        severity: "BLOCK",
        message: "Связь применимости должна ссылаться на факт и доказательство того же источника, иметь нижележащий scope, конкретные уникальные объекты, основание и аттестацию менеджера.",
        recordId: applicability.id,
      });
      continue;
    }
    for (const targetId of targets) {
      const targetExists = applicability.targetScope === "BUILDING"
        ? buildingById.has(targetId)
        : lotById.has(targetId);
      const hierarchyMatches = fact.scope === "COMPLEX"
        ? applicability.targetScope === "BUILDING"
          ? buildingById.get(targetId)?.complexId === fact.subjectId
          : (() => {
              const lot = lotById.get(targetId);
              return !!lot && buildingById.get(lot.buildingId)?.complexId === fact.subjectId;
            })()
        : fact.scope === "BUILDING" && applicability.targetScope === "LOT"
          ? lotById.get(targetId)?.buildingId === fact.subjectId
          : false;
      if (!targetExists || !hierarchyMatches) {
        issues.push({
          code: "fact_applicability_target_mismatch",
          severity: "BLOCK",
          message: "Факт нельзя распространить на объект вне иерархии исходного ЖК или корпуса.",
          subjectId: targetId,
          recordId: applicability.id,
        });
      }
    }
    if (!isPassportFactApplicabilityCurrent(applicability, asOf)) {
      issues.push({
        code: "fact_applicability_not_current",
        severity: "REVIEW",
        message: "Период применимости факта ещё не начался или уже завершился.",
        recordId: applicability.id,
      });
    }
  }

  for (const media of draft.media) {
    if (!validSubjects.get(media.subjectScope)?.has(media.subjectId) || !sourceIds.has(media.sourceId)) {
      issues.push({
        code: "media_scope_or_source_invalid",
        severity: "BLOCK",
        message: "Медиа должно ссылаться на существующий объект и источник.",
        subjectId: media.subjectId,
        recordId: media.id,
      });
    }
    if (media.artifactId && !artifactIds.has(media.artifactId)) {
      issues.push({
        code: "media_artifact_missing",
        severity: "BLOCK",
        message: "Медиа ссылается на отсутствующий артефакт.",
        recordId: media.id,
      });
    }
    if (media.rightsStatus !== "CONFIRMED") {
      issues.push({
        code: "media_rights_not_confirmed",
        severity: media.rightsStatus === "DENIED" ? "BLOCK" : "REVIEW",
        message: "Права на использование медиа не подтверждены.",
        subjectId: media.subjectId,
        recordId: media.id,
      });
    }
    if (media.kind === "VISUALIZATION" && !isNonEmpty(media.displayLabel)) {
      issues.push({
        code: "visualization_label_missing",
        severity: "REVIEW",
        message: "Визуализация должна быть явно подписана.",
        subjectId: media.subjectId,
        recordId: media.id,
      });
    }
    if (media.capturedAt && !isValidDate(media.capturedAt)) {
      issues.push({
        code: "media_date_invalid",
        severity: "BLOCK",
        message: "Дата создания или получения медиа указана некорректно.",
        subjectId: media.subjectId,
        recordId: media.id,
      });
    }
    if (media.leadMagnet) {
      const asset = media.leadMagnet;
      const sla = asset.sla;
      const durationValid = /^(?:в течение\s+)?\d+\s*(?:минут[а-яё]*|час[а-яё]*|рабочих?\s+дн[а-яё]*)$/i.test(sla.duration);
      if (!media.artifactId || media.rightsStatus !== "CONFIRMED" ||
          !isNonEmpty(media.rightsConfirmedBy) || !isValidDate(media.rightsConfirmedAt) ||
          Date.parse(media.rightsConfirmedAt ?? "") > Date.parse(asOf) ||
          asset.approvalStatus !== "APPROVED" ||
          !isNonEmpty(asset.approvedBy) || !isValidDate(asset.approvedAt) ||
          Date.parse(asset.approvedAt ?? "") > Date.parse(asOf) ||
          !isNonEmpty(asset.ownerId) || !isValidDate(asset.validUntil) ||
          Date.parse(asset.validUntil) <= Date.parse(asOf) ||
          !asset.deliveryChannels.includes("AVITO_CHAT") ||
          !isNonEmpty(asset.deliverableSummary) ||
          !isNonEmpty(sla.confirmedBy) || !isValidDate(sla.confirmedAt) ||
          Date.parse(sla.confirmedAt) > Date.parse(asOf) ||
          !isNonEmpty(sla.processRef) || !durationValid) {
        issues.push({
          code: "lead_magnet_operational_attestation_invalid",
          severity: "BLOCK",
          message: "Для лид-магнита нужны существующий артефакт, подтверждённые права и одобрение, ответственный, срок действия, доставка в чате Avito и подтверждённый SLA.",
          subjectId: media.subjectId,
          recordId: media.id,
        });
      }
    }
  }

  issues.push(...evaluatePassportFactPolicies(draft, asOf));

  const status = issues.some((issue) => issue.severity === "BLOCK")
    ? "BLOCKED"
    : issues.length > 0
      ? "NEEDS_REVIEW"
      : "VALID";
  return { status, issues };
}
