export type NewBuildListingScope = "LOT" | "COMPLEX_CARD" | "MULTI_LOT_SERIES";
export type NewBuildConstructionStage = "PLANNED" | "UNDER_CONSTRUCTION" | "COMMISSIONED" | "UNKNOWN";
export type NewBuildMediaKind =
  | "UNIT_PLAN" | "TYPICAL_PLAN" | "MASTER_PLAN" | "REAL_INTERIOR" | "SHOWROOM"
  | "VISUALIZATION" | "REAL_FACADE" | "REAL_LOBBY" | "REAL_COURTYARD"
  | "REAL_VIEW" | "CONSTRUCTION_PROGRESS" | "LOCATION" | "INFOGRAPHIC" | "VIDEO" | "OTHER";
export type NewBuildEvidenceScope = "LOT" | "BUILDING" | "COMPLEX";

export interface NewBuildFact {
  key: string;
  value: string | number;
  scope: NewBuildEvidenceScope;
  verified: boolean;
  /** Exact source passport observation; retained across the copywriting boundary. */
  passportFactId?: string;
  observedAt?: string;
  reviewedAt?: string;
  confidence?: number;
  sourceKind?: "DEVELOPER_WEBSITE" | "PROJECT_DOCUMENT" | "AUTHORIZED_INVENTORY" | "OPERATOR" | "MAP_PROVIDER" | "SECONDARY";
  subjectId?: string;
  sourceReference?: string;
  evidenceReference?: string;
  checkedAt?: string;
  checkedBy?: string;
  checkEvidenceReference?: string;
  buildingId?: string;
  /** Keeps original scope while recording the explicitly approved target lot. */
  appliesTo?: {
    relationId: string;
    targetScope: "LOT";
    targetSubjectId: string;
    rationale: string;
    evidenceReference: string;
    reviewedBy: string;
    reviewedAt: string;
  };
}

export interface NewBuildLot {
  id: string;
  buildingId?: string;
  facts: readonly NewBuildFact[];
}

export interface NewBuildBuildingFacts {
  buildingId: string;
  facts: readonly NewBuildFact[];
}

export interface NewBuildMediaItem {
  id: string;
  name: string;
  kind: NewBuildMediaKind;
  subjectScope: "LOT" | "BUILDING" | "COMPLEX" | "LOCATION" | "OTHER";
  lotId?: string;
  buildingId?: string;
  source: "OPERATOR_UPLOAD" | "DEVELOPER" | "AGENCY" | "UNKNOWN";
  sourceReference?: string;
  rights: "CONFIRMED" | "PENDING" | "DENIED" | "UNKNOWN";
  capturedAt?: string;
  isVisualization: boolean;
  displayLabel?: string;
}

export interface NewBuildIntakeProfile {
  marketType: "NEW_BUILD";
  listingScope: NewBuildListingScope;
  constructionStage: NewBuildConstructionStage;
  city: string;
  complexName: string;
  lots: readonly NewBuildLot[];
  complexFacts: readonly NewBuildFact[];
  /** Optional for backwards compatibility; preserves corpus-specific facts separately. */
  buildingFacts?: readonly NewBuildBuildingFacts[];
  media: readonly NewBuildMediaItem[];
}

export type NewBuildIntakeStatus = "READY" | "NEEDS_HUMAN_REVIEW" | "BLOCKED";

export interface NewBuildIntakeIssue {
  code: string;
  severity: "REVIEW" | "BLOCK";
  message: string;
  mediaId?: string;
  lotId?: string;
}

export interface NewBuildIntakeReport {
  status: NewBuildIntakeStatus;
  issues: NewBuildIntakeIssue[];
  requestedMedia: Array<{ kind: NewBuildMediaKind; lotId?: string; reason: string }>;
  eligibleMediaIds: string[];
}

export function shouldUseNewBuildWorkflow(marketType: string | undefined): boolean {
  return marketType === "NEW_BUILD";
}

function validDate(value: string | undefined): boolean {
  return value !== undefined && Number.isFinite(Date.parse(value));
}

function ageInDays(value: string | undefined, asOf: string): number | undefined {
  if (!validDate(value) || !validDate(asOf)) return undefined;
  return (Date.parse(asOf) - Date.parse(value!)) / 86_400_000;
}

/**
 * Price, like availability, is time-sensitive inventory data. When a price is
 * present it must carry its own recent reviewer/evidence envelope before XML
 * publication; absence remains the copy-acceptance gate's responsibility.
 */
export function validateLotPriceFreshness(
  profile: NewBuildIntakeProfile,
  asOf = new Date().toISOString(),
): NewBuildIntakeIssue[] {
  if (profile.listingScope !== "LOT" && profile.listingScope !== "MULTI_LOT_SERIES") return [];
  return profile.lots.flatMap((lot) => {
    const matches = lot.facts.filter((fact) =>
      ["price", "priceRubles", "lot.price"].includes(fact.key));
    if (matches.length === 0) return [];
    const price = matches.length === 1 ? matches[0] : undefined;
    const age = ageInDays(price?.checkedAt, asOf);
    const fresh = age !== undefined && age >= 0 && age <= 1;
    const normalizedPrice = String(price?.value ?? "").replace(/(?:₽|руб(?:лей|ля|ль)?)/giu, "").replace(/[\\s\\u00a0]/g, "").replace(/,/g, ".");
    const numericValue = typeof price?.value === "number" ? price.value : Number(normalizedPrice);
    if (!price || price.scope !== "LOT" || price.appliesTo !== undefined ||
        !price.verified || !Number.isFinite(numericValue) || numericValue <= 0 ||
        !fresh || !price.checkedBy?.trim() || !price.checkEvidenceReference?.trim()) {
      return [{
        code: "lot_price_unconfirmed",
        severity: "BLOCK" as const,
        message: "Для публикации конкретного лота требуется подтверждённая цена с отдельной проверкой не старше 24 часов.",
        lotId: lot.id,
      }];
    }
    return [];
  });
}

export function validateLotAvailability(
  profile: NewBuildIntakeProfile,
  asOf = new Date().toISOString(),
): NewBuildIntakeIssue[] {
  if (profile.listingScope !== "LOT" && profile.listingScope !== "MULTI_LOT_SERIES") return [];
  return profile.lots.flatMap((lot) => {
    const matches = lot.facts.filter((fact) =>
      ["availability", "lot.availability", "availabilityStatus", "lotAvailability"].includes(fact.key));
    const availability = matches.length === 1 ? matches[0] : undefined;
    const age = ageInDays(availability?.checkedAt, asOf);
    const fresh = age !== undefined && age >= 0 && age <= 1;
    const value = typeof availability?.value === "string"
      ? availability.value.trim().toLocaleLowerCase("ru").replace(/[_-]/g, " ")
      : "";
    const available = ["available", "in stock", "for sale", "в продаже"].includes(value) ||
      value.startsWith("свобод") || value.startsWith("доступн");
    if (!availability || availability.scope !== "LOT" || availability.appliesTo !== undefined ||
        !availability.verified || !fresh || !availability.checkedBy?.trim() ||
        !availability.checkEvidenceReference?.trim()) {
      return [{
        code: "lot_availability_unconfirmed",
        severity: "BLOCK" as const,
        message: "Для публикации конкретного лота требуется подтверждённое наличие с отдельной проверкой не старше 24 часов.",
        lotId: lot.id,
      }];
    }
    if (!available) {
      return [{
        code: "lot_not_available",
        severity: "BLOCK" as const,
        message: "Лот не отмечен как доступный для предложения; публикация конкретной квартиры заблокирована.",
        lotId: lot.id,
      }];
    }
    return [];
  });
}

export function validateNewBuildIntake(
  profile: NewBuildIntakeProfile,
  asOf = new Date().toISOString(),
): NewBuildIntakeReport {
  const issues: NewBuildIntakeIssue[] = [
    ...validateLotAvailability(profile, asOf),
  ];
  const lotIds = new Set(profile.lots.map((lot) => lot.id));
  const seenLotIds = new Set<string>();
  const buildingIds = new Set((profile.buildingFacts ?? []).map((item) => item.buildingId));
  for (const lot of profile.lots) {
    if (!lot.id.trim()) {
      issues.push({ code: "lot_id_missing", severity: "BLOCK", message: "У каждого лота должен быть непустой ID." });
    } else if (seenLotIds.has(lot.id)) {
      issues.push({ code: "lot_id_duplicate", severity: "BLOCK", message: "ID лота повторяется; факты разных квартир могут смешаться.", lotId: lot.id });
    }
    seenLotIds.add(lot.id);
  }

  if (!profile.city.trim()) issues.push({ code: "city_missing", severity: "BLOCK", message: "Укажите город новостройки." });
  if (!profile.complexName.trim()) issues.push({ code: "complex_missing", severity: "BLOCK", message: "Укажите название ЖК." });
  if (profile.constructionStage === "UNKNOWN") {
    issues.push({ code: "construction_stage_unknown", severity: "REVIEW", message: "Стадия строительства не подтверждена." });
  }

  if (profile.listingScope === "LOT" && profile.lots.length !== 1) {
    issues.push({ code: "lot_scope_requires_one_lot", severity: "BLOCK", message: "Для объявления отдельной квартиры нужен ровно один лот." });
  }
  if (profile.listingScope === "MULTI_LOT_SERIES" && profile.lots.length < 2) {
    issues.push({ code: "series_requires_multiple_lots", severity: "BLOCK", message: "Для серии нужны минимум два самостоятельных лота." });
  }

  for (const lot of profile.lots) {
    const seenFactKeys = new Set<string>();
    for (const fact of lot.facts) {
      const factKey = typeof fact.key === "string" ? fact.key.trim() : "";
      if (!factKey) {
        issues.push({ code: "lot_fact_key_missing", severity: "BLOCK", message: "У факта квартиры должен быть непустой ключ.", lotId: lot.id });
      } else if (seenFactKeys.has(factKey)) {
        issues.push({ code: "lot_fact_key_duplicate", severity: "BLOCK", message: "Ключ характеристики повторяется внутри одного лота.", lotId: lot.id });
      }
      seenFactKeys.add(factKey);
      if ((typeof fact.value === "string" && !fact.value.trim()) ||
          (typeof fact.value === "number" && !Number.isFinite(fact.value)) ||
          (typeof fact.value !== "string" && typeof fact.value !== "number")) {
        issues.push({ code: "lot_fact_value_invalid", severity: "BLOCK", message: "У факта квартиры должно быть непустое текстовое или конечное числовое значение.", lotId: lot.id });
      }
      const validDirectScope = fact.scope === "LOT" && fact.appliesTo === undefined;
      const validExplicitApplicability = fact.scope !== "LOT" &&
        fact.appliesTo?.targetScope === "LOT" &&
        fact.appliesTo.targetSubjectId === lot.id &&
        !!fact.appliesTo.relationId.trim() &&
        !!fact.appliesTo.rationale.trim() &&
        !!fact.appliesTo.evidenceReference.trim() &&
        !!fact.appliesTo.reviewedBy.trim() && validDate(fact.appliesTo.reviewedAt);
      if (!validDirectScope && !validExplicitApplicability) {
        issues.push({ code: "lot_fact_scope_mismatch", severity: "BLOCK", message: "Факт другого scope допускается в лоте только через отдельную подтверждённую связь применимости к этому лоту.", lotId: lot.id });
      }
      if (fact.scope === "BUILDING" && fact.buildingId !== lot.buildingId) {
        issues.push({ code: "lot_fact_building_applicability_mismatch", severity: "BLOCK", message: "Факт корпуса применён не к квартире из этого корпуса.", lotId: lot.id });
      }
      if (!fact.verified) {
        issues.push({ code: "lot_fact_unverified", severity: "REVIEW", message: "Факт квартиры не подтверждён и не может использоваться как установленное преимущество.", lotId: lot.id });
      }
    }
  }
  const seenComplexFactKeys = new Set<string>();
  for (const fact of profile.complexFacts) {
    const factKey = typeof fact.key === "string" ? fact.key.trim() : "";
    if (!factKey) {
      issues.push({ code: "complex_fact_key_missing", severity: "BLOCK", message: "У факта ЖК должен быть непустой ключ." });
    } else if (seenComplexFactKeys.has(factKey)) {
      issues.push({ code: "complex_fact_key_duplicate", severity: "BLOCK", message: "Ключ характеристики повторяется среди фактов ЖК." });
    }
    seenComplexFactKeys.add(factKey);
    if ((typeof fact.value === "string" && !fact.value.trim()) ||
        (typeof fact.value === "number" && !Number.isFinite(fact.value)) ||
        (typeof fact.value !== "string" && typeof fact.value !== "number")) {
      issues.push({ code: "complex_fact_value_invalid", severity: "BLOCK", message: "У факта ЖК должно быть непустое текстовое или конечное числовое значение." });
    }
    if (fact.scope !== "COMPLEX") {
      issues.push({ code: "complex_fact_scope_mismatch", severity: "BLOCK", message: "Факт отдельной квартиры нельзя хранить среди фактов ЖК." });
    }
    if (!fact.verified) {
      issues.push({ code: "complex_fact_unverified", severity: "REVIEW", message: "Факт ЖК не подтверждён и не может использоваться как установленное преимущество." });
    }
  }

  const seenBuildingIds = new Set<string>();
  for (const building of profile.buildingFacts ?? []) {
    if (!building.buildingId.trim() || seenBuildingIds.has(building.buildingId)) {
      issues.push({ code: "building_fact_set_identity_invalid", severity: "BLOCK", message: "У набора фактов корпуса должен быть уникальный ID корпуса." });
    }
    seenBuildingIds.add(building.buildingId);
    const seenKeys = new Set<string>();
    for (const fact of building.facts) {
      if (!fact.key.trim() || seenKeys.has(fact.key)) {
        issues.push({ code: "building_fact_key_invalid", severity: "BLOCK", message: "Ключ факта корпуса должен быть непустым и уникальным.", lotId: undefined });
      }
      seenKeys.add(fact.key);
      if ((typeof fact.value === "string" && !fact.value.trim()) ||
          (typeof fact.value === "number" && !Number.isFinite(fact.value)) ||
          (typeof fact.value !== "string" && typeof fact.value !== "number")) {
        issues.push({ code: "building_fact_value_invalid", severity: "BLOCK", message: "У факта корпуса должно быть непустое текстовое или конечное числовое значение." });
      }
      if (fact.scope !== "BUILDING" || fact.buildingId !== building.buildingId) {
        issues.push({ code: "building_fact_scope_mismatch", severity: "BLOCK", message: "Факт корпуса должен ссылаться на соответствующий корпус." });
      }
      if (!fact.verified) {
        issues.push({ code: "building_fact_unverified", severity: "REVIEW", message: "Факт корпуса не подтверждён и не может использоваться как установленное преимущество." });
      }
    }
  }

  const eligibleMediaIds: string[] = [];
  const seenMediaIds = new Set<string>();
  for (const media of profile.media) {
    if (!media.id.trim()) {
      issues.push({ code: "media_id_missing", severity: "BLOCK", message: "У каждого изображения должен быть непустой ID." });
    } else if (seenMediaIds.has(media.id)) {
      issues.push({ code: "media_id_duplicate", severity: "BLOCK", message: "ID изображения повторяется; оценка и связь с лотом неоднозначны.", mediaId: media.id });
    }
    seenMediaIds.add(media.id);
    if (media.subjectScope === "LOT" && (!media.lotId || !lotIds.has(media.lotId))) {
      issues.push({ code: "media_lot_link_missing", severity: "REVIEW", message: "Не подтверждена связь материала с конкретным лотом.", mediaId: media.id });
    }
    const mediaScopeConflict = media.subjectScope !== "LOT" && !!media.lotId;
    if (media.subjectScope === "BUILDING" && (!media.buildingId || !buildingIds.has(media.buildingId))) {
      issues.push({ code: "media_building_link_missing", severity: "REVIEW", message: "Не подтверждена связь материала с конкретным корпусом.", mediaId: media.id });
    }
    if (media.subjectScope !== "BUILDING" && media.buildingId) {
      issues.push({ code: "media_building_scope_conflict", severity: "REVIEW", message: "Материал не уровня корпуса, но связан с ID корпуса.", mediaId: media.id });
    }
    if (mediaScopeConflict) {
      issues.push({ code: "media_scope_conflict", severity: "REVIEW", message: "Материал уровня ЖК или локации ошибочно связан с отдельным лотом.", mediaId: media.id });
    }
    if (media.rights === "DENIED") {
      issues.push({ code: "media_rights_denied", severity: "BLOCK", message: "Материал нельзя использовать: права не подтверждены или запрещены.", mediaId: media.id });
      continue;
    }
    if (media.rights !== "CONFIRMED" || media.source === "UNKNOWN") {
      issues.push({ code: "media_provenance_unverified", severity: "REVIEW", message: "Источник или права использования материала требуют проверки.", mediaId: media.id });
    }
    if (media.isVisualization && !media.displayLabel?.trim()) {
      issues.push({ code: "visualization_label_missing", severity: "REVIEW", message: "Визуализацию необходимо явно подписать.", mediaId: media.id });
    }
    if (media.capturedAt && !validDate(media.capturedAt)) {
      issues.push({ code: "media_date_invalid", severity: "REVIEW", message: "Дата материала указана в неверном формате.", mediaId: media.id });
    }
    if (media.rights === "CONFIRMED" && media.source !== "UNKNOWN" &&
        (!media.isVisualization || !!media.displayLabel?.trim()) &&
        !mediaScopeConflict &&
        !(media.subjectScope === "LOT" && (!media.lotId || !lotIds.has(media.lotId)))) {
      eligibleMediaIds.push(media.id);
    }
  }

  const requestedMedia: NewBuildIntakeReport["requestedMedia"] = [];
  if (profile.listingScope === "LOT") {
    const lotId = profile.lots[0]?.id;
    if (lotId && !profile.media.some((item) => item.kind === "UNIT_PLAN" && item.subjectScope === "LOT" && item.lotId === lotId)) {
      requestedMedia.push({ kind: "UNIT_PLAN", lotId, reason: "Нужен план именно этой квартиры с подтверждёнными параметрами." });
    }
  } else if (profile.listingScope === "COMPLEX_CARD" &&
      !profile.media.some((item) => item.kind === "MASTER_PLAN" || item.kind === "TYPICAL_PLAN")) {
    requestedMedia.push({ kind: "MASTER_PLAN", reason: "Нужен генплан или типовой план, относящийся ко всему ЖК." });
  } else if (profile.listingScope === "MULTI_LOT_SERIES") {
    for (const lot of profile.lots) {
      if (!profile.media.some((item) => item.kind === "UNIT_PLAN" && item.subjectScope === "LOT" && item.lotId === lot.id)) {
        requestedMedia.push({ kind: "UNIT_PLAN", lotId: lot.id, reason: "Нужен план конкретного лота для его отличия от остальных." });
      }
    }
  }

  const status: NewBuildIntakeStatus = issues.some((item) => item.severity === "BLOCK")
    ? "BLOCKED"
    : issues.length > 0 || requestedMedia.length > 0 ? "NEEDS_HUMAN_REVIEW" : "READY";

  return { status, issues, requestedMedia, eligibleMediaIds };
}
