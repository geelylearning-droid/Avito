import type { Property, Provenance } from "../../domain/model.js";
import type { PropertyPassportVersion } from "../../domain/property-passport.js";
import type { CopywriterInput, CopywriterModel } from "./ai-copywriter.js";
import { createReviewedVariants, rankReviewedVariants, type ReviewedContent } from "./content-pipeline.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import type { BuyerBriefInput } from "./description-intelligence.js";
import { loadPassportOwnerContext } from "../property/passport-owner-context.js";
import type { NewBuildConstructionStage } from "./newbuild-intake.js";
import { toNewBuildIntakeProfile } from "../../integrations/property-collector/passport-newbuild-intake-adapter.js";
import { ownerSelectedLeadMagnetsFromPassportVersion } from "../property/passport-lead-magnet.js";
import type { ListingConversionObservation } from "./listing-conversion-intelligence.js";
import { buildCopywriterPerformanceContext } from "./copywriter-performance-context.js";
import { requiredNewBuildCopyAngles } from "./copy-critic.js";
import { buildComplexMarketingProfile, type NearbyDestinationInput } from "../property/build-complex-marketing-profile.js";

export interface PassportCopywriterPreparation {
  status: "READY_TO_GENERATE" | "BLOCKED";
  passportId: string;
  passportVersion: number;
  selectedLotId: string;
  input?: CopywriterInput;
  issues: Array<{ code: string; severity: "REVIEW" | "BLOCK"; message: string; recordId?: string }>;
  intakeStatus: "READY" | "NEEDS_HUMAN_REVIEW" | "BLOCKED";
}

export interface GeneratePassportNewBuildCopyInput {
  version: PropertyPassportVersion;
  selectedLotId: string;
  constructionStage: NewBuildConstructionStage;
  audience?: string;
  buyerBrief?: BuyerBriefInput;
  brokerPersona?: CopywriterInput["brokerPersona"];
  maxTitleLength?: number;
  editorialGuidance?: CopywriterInput["editorialGuidance"];
}

export interface GeneratePassportNewBuildCopyResult extends PassportCopywriterPreparation {
  variants: ReviewedContent[];
}

const FACT_KEY_ALIASES: Readonly<Record<string, string>> = {
  "complex.name": "complex",
  "complex.university_distance_m": "universityDistanceM",
  "lot.property_type": "propertyType",
  "complex.developer": "developer",
  "complex.city": "city",
  "complex.district": "district",
  "lot.total_area": "areaM2",
  "lot.kitchen_area": "kitchenAreaM2",
  "lot.floor": "floor",
  "building.floors_total": "floorsTotal",
  "lot.rooms": "rooms",
  "lot.availability": "availability",
  "lot.price": "priceRubles",
  "building.handover": "deliveryDate",
  "building.finish": "finishComposition",
};

const COPYWRITER_FACT_KEYS = new Set([
  "developer", "developerName", "city", "district", "microLocation", "complex", "complexName", "propertyType",
  "rooms", "roomCount", "roomFormatConfirmed", "avitoRoomFormat", "areaM2", "kitchenAreaM2", "bedroomAreaM2", "floor", "floorsTotal",
  "availability", "lotAvailability", "availabilityStatus", "lot.availability", "priceRubles", "price",
  "priceValidityDate", "priceCheckedAt", "delivery", "deliveryDate", "handoverDate", "dealScheme",
  "transactionScheme", "contractType", "finishComposition", "finishDetails", "schoolWalkTime", "school",
  "schoolDistance", "kindergartenWalkTime", "kindergarten", "kindergartenDistance", "stopWalkTime", "universityDistanceM",
  "transportStop", "stop", "transport", "address", "view", "layout", "renovation",
  // Canonical passport keys used by editorial angle selection must remain model-visible.
  "complex.courtyard", "building.elevator", "building.elevators",
  "complex.park", "complex.square", "complex.school", "complex.kindergarten",
  "complex.hospital", "complex.clinic", "complex.healthcare", "complex.pharmacy",
  "complex.grocery", "complex.shopping", "complex.public_transport", "complex.transport_stop",
  "lot.bedroom_area", "lot.layout", "lot.storage", "lot.pantry", "lot.balcony", "lot.loggia",
  "lot.terrace", "lot.ceiling_height", "lot.window_view",
  "lot.price_per_m2", "lot.purchase_cost", "lot.down_payment", "lot.equity_contribution",
  ...Array.from({ length: 20 }, (_, index) => "feature" + (index + 1)),
  ...Array.from({ length: 20 }, (_, index) => "transport" + (index + 1)),
]);

function sourceKind(sourceKind: string | undefined): Provenance["source"] | undefined {
  if (!sourceKind) return undefined;
  return sourceKind === "OPERATOR" ? "operator" : "property_system";
}

function copywriterFacts(
  version: PropertyPassportVersion,
  facts: readonly import("./newbuild-intake.js").NewBuildFact[],
  issues: PassportCopywriterPreparation["issues"],
): VerifiedPropertyFact[] {
  const result: VerifiedPropertyFact[] = [];
  const seen = new Map<string, string | number>();
  for (const fact of facts) {
    if (!fact.verified) continue;
    const key = FACT_KEY_ALIASES[fact.key] ?? fact.key;
    if (!COPYWRITER_FACT_KEYS.has(key)) {
      issues.push({
        code: "passport_fact_key_not_mapped",
        severity: "REVIEW",
        message: `Подтверждённый факт «${fact.key}» пока не включён в словарь полей генератора и не передан модели.`,
        recordId: fact.passportFactId,
      });
      continue;
    }
    const previousValue = seen.get(key);
    if (seen.has(key)) {
      const sameValue = typeof previousValue === typeof fact.value &&
        (typeof fact.value === "number"
          ? previousValue === fact.value
          : String(previousValue).trim() === fact.value.trim());
      if (sameValue) continue;
      issues.push({
        code: "passport_copywriter_fact_key_collision",
        severity: "BLOCK",
        message: `Несколько фактов паспорта преобразуются в одно поле генератора «${key}» с разными значениями; требуется разрешить конфликт.`,
        recordId: fact.passportFactId,
      });
      continue;
    }
    const kind = sourceKind(fact.sourceKind);
    if (!kind || !fact.passportFactId || !fact.observedAt || !fact.evidenceReference) {
      issues.push({
        code: "passport_copywriter_lineage_incomplete",
        severity: "REVIEW",
        message: `Для факта «${fact.key}» отсутствует часть сведений об источнике; черновик всё равно можно создать.`,
        recordId: fact.passportFactId,
      });
      continue;
    }
    seen.set(key, fact.value);
    result.push({
      key,
      value: fact.value,
      provenance: {
        source: kind,
        sourceRecordId: fact.passportFactId,
        observedAt: fact.observedAt,
        ...(fact.reviewedAt ? { verifiedAt: fact.reviewedAt } : {}),
        ...(fact.confidence !== undefined ? { confidence: fact.confidence } : {}),
        ...(fact.sourceReference ? { sourceReference: fact.sourceReference } : {}),
        evidenceReference: fact.evidenceReference,
        passportId: version.passportId,
        passportVersion: version.version,
        passportScope: fact.scope,
        passportSubjectId: fact.subjectId,
        ...(fact.appliesTo ? { applicabilityRelationId: fact.appliesTo.relationId } : {}),
      },
      ...(fact.checkedAt ? { checkedAt: fact.checkedAt } : {}),
      ...(fact.checkedBy ? { checkedBy: fact.checkedBy } : {}),
      ...(fact.checkEvidenceReference ? { checkEvidenceReference: fact.checkEvidenceReference } : {}),
    });
  }
  return result;
}

function numericFact(facts: readonly VerifiedPropertyFact[], key: string): number | undefined {
  const fact = facts.find((item) => item.key === key);
  return typeof fact?.value === "number" && Number.isFinite(fact.value) ? fact.value : undefined;
}

function stringFact(facts: readonly VerifiedPropertyFact[], key: string): string | undefined {
  const fact = facts.find((item) => item.key === key);
  return typeof fact?.value === "string" && fact.value.trim() ? fact.value.trim() : undefined;
}

const NEARBY_FACT_CATEGORIES: Readonly<Record<string, NearbyDestinationInput["category"]>> = {
  "complex.park": "PARK",
  "complex.square": "SQUARE",
  "complex.school": "SCHOOL",
  "complex.kindergarten": "KINDERGARTEN",
  "complex.hospital": "HEALTHCARE",
  "complex.clinic": "HEALTHCARE",
  "complex.healthcare": "HEALTHCARE",
  "complex.pharmacy": "PHARMACY",
  "complex.grocery": "GROCERY",
  "complex.shopping": "SHOPPING",
  "complex.public_transport": "PUBLIC_TRANSPORT",
  "complex.transport_stop": "PUBLIC_TRANSPORT",
};

function nearbyDestinationsFromFacts(facts: readonly VerifiedPropertyFact[]): NearbyDestinationInput[] {
  return facts.flatMap((fact) => {
    const category = NEARBY_FACT_CATEGORIES[fact.key.toLocaleLowerCase("en")];
    if (!category || typeof fact.value !== "string" || !fact.provenance.sourceRecordId) return [];
    const raw = fact.value.trim();
    const minuteMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*мин(?:ут(?:а|ы|ах)?|\.)?\s*(?:пешком|ходьбы)/iu);
    const distanceMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*(?:м|метр(?:а|ов)?)\s+пешком/iu);
    const walkingMinutes = minuteMatch ? Number(minuteMatch[1]!.replace(",", ".")) : undefined;
    const walkingDistanceMeters = distanceMatch ? Number(distanceMatch[1]!.replace(",", ".")) : undefined;
    let name = raw
      .replace(/^\s*\d+(?:[.,]\d+)?\s*мин(?:ут(?:а|ы|ах)?|\.)?\s*(?:пешком|ходьбы)\s+до\s+/iu, "")
      .replace(/\s*(?:—|–|-|,|в)?\s*\d+(?:[.,]\d+)?\s*мин(?:ут(?:а|ы|ах)?|\.)?\s*(?:пешком|ходьбы)\s*$/iu, "")
      .replace(/\s*(?:(?:находится|расположен[аоы]?)\s+)?(?:в\s+)?\d+(?:[.,]\d+)?\s*мин(?:ут(?:а|ы|ах)?|\.)?\s*(?:пешком|ходьбы)\s*$/iu, "")
      .replace(/\s+(?:находится|расположен[аоы]?)$/iu, "")
      .replace(/\s*(?:—|–|-|,)?\s*\d+(?:[.,]\d+)?\s*(?:м|метр(?:а|ов)?)\s+пешком\s*$/iu, "")
      .replace(/[\s,;—–-]+$/u, "").trim();
    if (!name) name = category === "PARK" ? "Парк" : category === "SQUARE" ? "Сквер"
      : category === "SCHOOL" ? "Школа" : category === "KINDERGARTEN" ? "Детский сад"
      : category === "PHARMACY" ? "Аптека" : category === "GROCERY" ? "Продуктовый магазин"
      : category === "SHOPPING" ? "Торговый объект" : category === "PUBLIC_TRANSPORT" ? "Остановка общественного транспорта"
      : "Медицинское учреждение";
    return [{
      id: "passport-destination-" + fact.provenance.sourceRecordId,
      name,
      category,
      ...(walkingMinutes !== undefined && Number.isFinite(walkingMinutes) && walkingMinutes > 0 ? { walkingMinutes } : {}),
      ...(walkingDistanceMeters !== undefined && Number.isFinite(walkingDistanceMeters) && walkingDistanceMeters > 0 ? { walkingDistanceMeters } : {}),
      routeBasis: "OWNER_SUPPLIED",
      sourceFactIds: [fact.provenance.sourceRecordId],
    }];
  });
}

function formatDisplayedCharacteristicValue(value: string | number): string {
  const raw = String(value).trim();
  const numeric = Number(raw.replace(/[\s\u00a0]/g, "").replace(",", "."));
  return raw && Number.isFinite(numeric)
    ? new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 2 }).format(numeric).replace(/\u00a0/g, " ")
    : raw;
}

/**
 * Builds the exact structured-field labels/values used by the new-build listing
 * review surface. Only verified, lot-scoped facts supplied by the passport adapter
 * can enter this list.
 */
export function buildDisplayedCharacteristics(
  facts: readonly Pick<VerifiedPropertyFact, "key" | "value">[],
): string[] {
  const values = new Map(facts.map((fact) => [fact.key, fact.value]));
  const result: string[] = [];
  const rooms = values.get("rooms");
  const area = values.get("areaM2");
  const floor = values.get("floor");
  const floorsTotal = values.get("floorsTotal");
  const price = values.get("priceRubles");
  const delivery = values.get("deliveryDate");
  const finish = values.get("finishComposition");

  // Supply the values buyers see, not field labels: descriptions normally repeat
  // "42,6 м²", not the UI label "Общая площадь: 42,6 м²".
  if (rooms !== undefined) result.push(formatDisplayedCharacteristicValue(rooms) + "-комнатная");
  if (area !== undefined) result.push(formatDisplayedCharacteristicValue(area) + " м²");
  if (floor !== undefined) result.push(formatDisplayedCharacteristicValue(floor) + " этаж");
  if (floorsTotal !== undefined) result.push(formatDisplayedCharacteristicValue(floorsTotal) + " этажей");
  if (price !== undefined) result.push(formatDisplayedCharacteristicValue(price) + " ₽");
  if (delivery !== undefined) result.push(String(delivery).trim());
  if (finish !== undefined) result.push(String(finish).trim());
  return result.filter((item) => item.length > 3);
}

export function preparePassportNewBuildCopywriterInput(
  input: GeneratePassportNewBuildCopyInput,
): PassportCopywriterPreparation {
  const { version } = input;
  const adapter = toNewBuildIntakeProfile(version.snapshot, {
    listingScope: "LOT",
    constructionStage: input.constructionStage,
    selectedLotIds: [input.selectedLotId],
  });
  const issues: PassportCopywriterPreparation["issues"] = adapter.adapterIssues.map((issue) => ({ ...issue }));
  if (!input.brokerPersona) issues.push({
    code: "agent_profile_missing",
    severity: "REVIEW",
    message: "Не настроен публичный профиль ответственного агента. Черновик можно создать, но персональный блок и готовность к публикации требуют заполнения профиля.",
  });
  if (adapter.passportValidation.status === "BLOCKED") {
    issues.push({ code: "passport_validation_advisory", severity: "REVIEW", message: "В паспорте есть замечания. Их можно учесть при редактировании, но они не останавливают создание черновика." });
  }
  if (version.status === "SUPERSEDED") {
    issues.push({
      code: "passport_version_superseded",
      severity: "BLOCK",
      message: "Нельзя генерировать объявление из заменённой версии паспорта.",
    });
  }
  for (const issue of adapter.intakeValidation.issues) {
    issues.push({ code: issue.code, severity: "REVIEW", message: issue.message, ...(issue.lotId ? { recordId: issue.lotId } : {}) });
  }
  const lot = adapter.profile.lots.find((item) => item.id === input.selectedLotId);
  if (!lot) {
    issues.push({
      code: "selected_lot_not_found",
      severity: "BLOCK",
      message: "Выбранная квартира отсутствует в текущей версии паспорта.",
      recordId: input.selectedLotId,
    });
  }
  const facts = copywriterFacts(version, lot?.facts ?? [], issues);
  // Keep the marketing profile inside the exact evidence boundary already
  // admitted to this lot's copywriter input. This excludes CANDIDATE/STALE/
  // conflicted facts and parent-scope facts without an explicit current
  // applicability relation; otherwise profile prose could reintroduce claims
  // that the verified-facts allowlist intentionally withheld.
  const copywriterFactIds = new Set(facts
    .map((fact) => fact.provenance.sourceRecordId)
    .filter((id): id is string => typeof id === "string" && id.length > 0));
  const scopedMarketingPassport = {
    ...version.snapshot,
    facts: version.snapshot.facts.filter((fact) => copywriterFactIds.has(fact.id)),
  };
  const nearbyDestinations = nearbyDestinationsFromFacts(facts);
  const marketingProfile = buildComplexMarketingProfile(scopedMarketingPassport, { passportVersion: version.version, nearbyDestinations });
  if (facts.length === 0) {
    issues.push({ code: "no_verified_facts_for_copywriter", severity: "REVIEW", message: "В паспорте пока нет подтверждённых фактов для контекста. Черновик можно создать и дополнить вручную.", recordId: input.selectedLotId });
  }
  const hasBlocker = issues.some((issue) => issue.severity === "BLOCK");
  if (hasBlocker) {
    return {
      status: "BLOCKED",
      passportId: version.passportId,
      passportVersion: version.version,
      selectedLotId: input.selectedLotId,
      issues,
      intakeStatus: adapter.intakeValidation.status,
    };
  }

  const availability = stringFact(facts, "availability")?.trim().toLocaleLowerCase("ru");
  const property: Property = {
    id: input.selectedLotId,
    ...(stringFact(facts, "complex") ? { complex: stringFact(facts, "complex") } : {}),
    ...(stringFact(facts, "address") ? { address: stringFact(facts, "address") } : {}),
    propertyType: stringFact(facts, "propertyType") ?? "UNKNOWN",
    ...(numericFact(facts, "rooms") !== undefined ? { rooms: numericFact(facts, "rooms") } : {}),
    ...(numericFact(facts, "areaM2") !== undefined ? { areaM2: numericFact(facts, "areaM2") } : {}),
    ...(numericFact(facts, "floor") !== undefined ? { floor: numericFact(facts, "floor") } : {}),
    ...(numericFact(facts, "floorsTotal") !== undefined ? { floorsTotal: numericFact(facts, "floorsTotal") } : {}),
    status: availability && ["available", "в продаже", "свободно"].includes(availability) ? "AVAILABLE" : "UNKNOWN",
    features: facts.filter((fact) => /^feature\d+$/.test(fact.key) && typeof fact.value === "string").map((fact) => String(fact.value)),
    advantages: [],
    disadvantages: [],
    infrastructureFacts: facts.filter((fact) => /^(school|kindergarten)/.test(fact.key) && typeof fact.value === "string").map((fact) => String(fact.value)),
    transportFacts: facts.filter((fact) => /^(transport|stop)/.test(fact.key) && typeof fact.value === "string").map((fact) => String(fact.value)),
    targetAudiences: [],
    provenance: Object.fromEntries(facts.map((fact) => [fact.key, fact.provenance])),
    createdAt: version.snapshot.createdAt,
    updatedAt: version.createdAt,
  };
  // Select one offer before generation; do not make the model or manager choose from a menu.
  const leadMagnetAssets = ownerSelectedLeadMagnetsFromPassportVersion(version, input.selectedLotId);
  if (leadMagnetAssets.length !== 1) {
    issues.push({
      code: "owner_selected_lead_magnet_required",
      severity: "BLOCK",
      message: "В паспорте не выбрано ровно одно основное предложение для покупателя. Выберите конкретный лид-магнит и укажите его название и пользу; без этого нельзя создавать готовое продающее объявление.",
      recordId: input.selectedLotId,
    });
    return {
      status: "BLOCKED",
      passportId: version.passportId,
      passportVersion: version.version,
      selectedLotId: input.selectedLotId,
      issues,
      intakeStatus: adapter.intakeValidation.status,
    };
  }
  const copywriterInput: CopywriterInput = {
    property,
    facts,
    passportVersion: version,
    marketingProfile,
    ...(leadMagnetAssets.length ? { leadMagnetAssets } : {}),
    ...(input.audience ? { audience: input.audience } : {}),
    ...(input.buyerBrief ? { buyerBrief: input.buyerBrief } : {}),
    ...(input.brokerPersona ? { brokerPersona: input.brokerPersona } : {}),
    displayedCharacteristics: buildDisplayedCharacteristics(facts),
    requiredAngles: requiredNewBuildCopyAngles(facts, input.buyerBrief),
    ...(input.maxTitleLength !== undefined ? { maxTitleLength: input.maxTitleLength } : {}),
    newBuild: true,
    ...(input.editorialGuidance?.length ? { editorialGuidance: input.editorialGuidance } : {}),
  };
  return {
    status: "READY_TO_GENERATE",
    passportId: version.passportId,
    passportVersion: version.version,
    selectedLotId: input.selectedLotId,
    input: copywriterInput,
    issues,
    intakeStatus: adapter.intakeValidation.status,
  };
}

export async function generateNewBuildVariantsFromLatestPassport(
  store: {
    getLatestVersion(passportId: string): Promise<PropertyPassportVersion | undefined>;
    getUploadArtifact?: (passportId: string, artifactId: string) => Promise<import("../../infrastructure/db/postgres-property-passport-store.js").StoredPassportUploadArtifact | undefined>;
  },
  model: CopywriterModel,
  input: Omit<GeneratePassportNewBuildCopyInput, "version"> & { passportId: string },
  performanceObservations: readonly ListingConversionObservation[] = [],
): Promise<GeneratePassportNewBuildCopyResult> {
  const version = await store.getLatestVersion(input.passportId);
  if (!version) throw new Error("Property passport not found.");
  const prepared = preparePassportNewBuildCopywriterInput({ ...input, version });
  if (prepared.status === "BLOCKED" || !prepared.input) {
    return { ...prepared, variants: [] };
  }
  const ownerContext = await loadPassportOwnerContext(version, store);
  prepared.issues.push(...ownerContext.issues);
  if (ownerContext.materials.length) prepared.input = { ...prepared.input, ownerContext: ownerContext.materials };
  const performanceContext = buildCopywriterPerformanceContext(prepared.input.property, performanceObservations);
  if (performanceContext) prepared.input = { ...prepared.input, performanceContext };
  let variants = await createReviewedVariants(model, prepared.input);
  const requiredAngles = prepared.input.requiredAngles ?? ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"] as const;
  const returnedAngles = new Set(variants.map((variant) => variant.angle));
  const missingAngles = requiredAngles.filter((angle) => !returnedAngles.has(angle));
  if (missingAngles.length > 0) {
    prepared.issues.push({
      code: "copy_variant_set_incomplete",
      severity: "REVIEW",
      message: "Генератор не вернул все запрошенные и релевантные углы подачи. Отсутствуют: " + missingAngles.join(", ") + ". Набор нельзя считать полноценным результатом.",
    });
    for (const variant of variants) {
      if (variant.content.complianceStatus === "PASSED") variant.content.complianceStatus = "REVIEW";
    }
  }
  // Intake notes remain visible to the operator, but optional offer readiness
  // and secondary intake status do not suppress a generated draft.
  // Select the primary draft after editorial ranking.
  variants = rankReviewedVariants(variants, prepared.input.buyerBrief);
  return { ...prepared, variants };
}
