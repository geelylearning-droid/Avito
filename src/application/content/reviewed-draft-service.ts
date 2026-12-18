import type { BulkPreparationPersistenceContext } from "../bulk-publication/preparation-contract.js";
import { createHash, randomUUID } from "node:crypto";
import type { ContentVersion, Property, Provenance } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "./content-engine.js";
import type { CopywriterModel } from "./ai-copywriter.js";
import { createReviewedVariants } from "./content-pipeline.js";
import { requireReviewedPassportDocument } from "./passport-review.js";
import { verifyDraftClaims, type FactVerificationDb } from "./fact-verification.js";

interface ReviewedDraftQueryable extends FactVerificationDb {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[] }>; 
}

export interface ReviewedDraftContentStore {
  saveDraft(
    property: Property,
    versions: readonly ContentVersion[],
    context: { city?: string; district?: string; searchIntent?: string },
    audit: {
      generatedByUserId: string;
      passportId?: string;
      model: string;
      inputSha256: string;
      generatedVersionIds: readonly string[];
      idempotencyKey?: string;
      resultPayload?: ReviewedDraftResponse;
      reviewedPassportFields?: Record<string, unknown>;
      verifiedFacts?: readonly VerifiedPropertyFact[];
      strictExistingProperty?: boolean;
      bulkPreparation?: BulkPreparationPersistenceContext;
    },
  ): Promise<boolean>;
  findIdempotentDraft?(input: {
    idempotencyKey: string;
    inputSha256: string;
    generatedByUserId: string;
    propertyId: string;
    passportId: string;
    reviewedPassportFields: Record<string, unknown>;
    verifiedFacts: readonly VerifiedPropertyFact[];
  }): Promise<ReviewedDraftResponse | undefined>;
}

export interface ReviewedDraftInput {
  property: Property;
  facts: VerifiedPropertyFact[];
  audience: string;
  searchIntent?: string;
  maxTitleLength: number;
  city: string;
  district?: string;
}

export interface ReviewedDraftResponse {
  model: string;
  generatedAt: string;
  propertyId: string;
  saved: boolean;
  variants: Array<{
    id: string;
    angle: string;
    title: string;
    description: string;
    complianceStatus: string;
    critique: unknown;
    usedFacts: string[];
  }>;
  textPassed: boolean;
  preparationChecklist: {
    readyForEmployeeReview: boolean;
    blockers: string[];
    checks: { propertyStatus: string; pricePresent: boolean; textPassed: boolean; photoCount: number };
    note: string;
  };
  note: string;
}

export type ReviewedDraftGenerationResult =
  | { status: "BLOCKED"; error: string; factVerification: { eligible: false; blockedClaims: Array<{ key: string; reasons: string[] }>; verifiedClaims: string[] } }
  | { status: "UNAVAILABLE"; error: string }
  | { status: "GENERATED"; response: ReviewedDraftResponse };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function deterministicUuid(seed: string): string {
  const bytes = createHash("sha256").update(seed, "utf8").digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function optionalNumber(value: unknown, name: string): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) throw new Error(name + " должен быть положительным числом");
  return parsed;
}

function optionalText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const result = value.trim();
  return result || undefined;
}

/** Convert the existing single-property form payload into the canonical draft input. */
export function buildReviewedDraftInput(raw: unknown): ReviewedDraftInput {
  if (!isObject(raw)) throw new Error("Некорректная карточка объекта");
  const rooms = optionalNumber(raw.rooms, "Комнатность");
  const area = optionalNumber(raw.area, "Площадь");
  const floor = optionalNumber(raw.floor, "Этаж");
  const floorsTotal = optionalNumber(raw.floorsTotal, "Этажность");
  const price = optionalNumber(raw.price, "Цена");
  const kitchenArea = optionalNumber(raw.kitchenArea, "Площадь кухни");
  if (floor && floorsTotal && floor > floorsTotal) throw new Error("Этаж не может быть выше этажности дома");
  const city = optionalText(raw.city) ?? "";
  const district = optionalText(raw.district);
  if (city.length > 120 || (district?.length ?? 0) > 120) throw new Error("Город и район не должны превышать 120 символов");
  const searchIntent = optionalText(raw.searchIntent);
  if (searchIntent && searchIntent.length > 200) throw new Error("Поисковая фраза не должна превышать 200 символов");
  const maxTitleLength = Number(raw.maxTitleLength ?? 50);
  if (!Number.isInteger(maxTitleLength) || maxTitleLength < 10 || maxTitleLength > 100) throw new Error("Некорректный лимит заголовка");
  const observedAt = new Date().toISOString();
  const passportId = typeof raw.passportId === "string" ? raw.passportId : undefined;
  const provenance: Provenance = { source: "operator", sourceRecordId: passportId ? "passport:" + passportId : "content-studio-form", observedAt, verifiedAt: observedAt };
  const facts: VerifiedPropertyFact[] = [];
  const add = (key: string, value: string | number | undefined): void => {
    if (value !== undefined && String(value).trim()) facts.push({ key, value, provenance });
  };
  add("rooms", rooms); add("areaM2", area); add("complex", optionalText(raw.complex)); add("windowOrientation", optionalText(raw.windowOrientation));
  add("address", optionalText(raw.address)); add("floor", floor); add("floorsTotal", floorsTotal);
  add("priceRubles", price); add("kitchenAreaM2", kitchenArea);
  const features = typeof raw.features === "string" ? raw.features.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 20) : [];
  const transport = typeof raw.transport === "string" ? raw.transport.split(/\r?\n/).map(x => x.trim()).filter(Boolean).slice(0, 20) : [];
  features.forEach((value, i) => add("feature" + (i + 1), value));
  transport.forEach((value, i) => add("transport" + (i + 1), value));
  const id = typeof raw.propertyId === "string" && /^[0-9a-f-]{36}$/i.test(raw.propertyId) ? raw.propertyId : randomUUID();
  const propertyStatus = raw.status === "AVAILABLE" ? "AVAILABLE" : raw.status === "RESERVED" ? "RESERVED" : raw.status === "SOLD" ? "SOLD" : "UNKNOWN";
  const property: Property = {
    id, propertyType: "apartment", status: propertyStatus, available: propertyStatus === "AVAILABLE",
    ...(rooms !== undefined ? { rooms } : {}), ...(area !== undefined ? { areaM2: area } : {}),
    ...(kitchenArea !== undefined ? { kitchenAreaM2: kitchenArea } : {}),
    ...(floor !== undefined ? { floor } : {}), ...(floorsTotal !== undefined ? { floorsTotal } : {}),
    ...(price !== undefined ? { priceKopecks: Math.round(price * 100) } : {}),
    ...(optionalText(raw.complex) ? { complex: optionalText(raw.complex) } : {}),
    ...(optionalText(raw.address) ? { address: optionalText(raw.address) } : {}),
    features: [...features, ...(optionalText(raw.windowOrientation) ? ["Ориентация окон: " + optionalText(raw.windowOrientation)] : [])], advantages: [], disadvantages: [], infrastructureFacts: [], transportFacts: transport,
    targetAudiences: [String(raw.audience ?? "Покупатели квартир")], provenance: {},
    createdAt: observedAt, updatedAt: observedAt,
  };
  if (!facts.length) throw new Error("Добавьте хотя бы одну характеристику объекта");
  return { property, facts, audience: String(raw.audience ?? ""), city, ...(district ? { district } : {}), ...(searchIntent ? { searchIntent } : {}), maxTitleLength };
}

/**
 * Shared, fail-closed draft orchestration. HTTP authentication and property grants
 * remain the caller responsibility; this service owns passport/fact gates,
 * generation, persistence/audit and preparation-readiness calculation.
 */
export async function generateReviewedDraft(options: {
  db: ReviewedDraftQueryable;
  contentStore?: ReviewedDraftContentStore;
  modelFactory: () => CopywriterModel;
  apiKeyConfigured: boolean;
  modelName: string;
  generatedByUserId: string;
  raw: unknown;
  idempotencyKey?: string;
  bulkPreparation?: BulkPreparationPersistenceContext;
}): Promise<ReviewedDraftGenerationResult> {
  const raw = options.raw;
  if (isObject(raw) && typeof raw.passportId === "string") {
    const propertyId = typeof raw.propertyId === "string" ? raw.propertyId : "";
    await requireReviewedPassportDocument(options.db, raw.passportId, propertyId, raw);
  }
  const input = buildReviewedDraftInput(raw);
  const factChecks = await verifyDraftClaims(options.db, input.property.id, input.facts);
  const rejectedClaims = factChecks.filter(check => !check.eligible);
  if (rejectedClaims.length) {
    return {
      status: "BLOCKED",
      error: "Нельзя создавать объявление: часть характеристик не подтверждена в профиле знаний объекта.",
      factVerification: {
        eligible: false,
        blockedClaims: rejectedClaims.map(check => ({ key: check.key, reasons: check.reasons })),
        verifiedClaims: factChecks.filter(check => check.eligible).map(check => check.key),
      },
    };
  }
  if (!options.contentStore) return { status: "UNAVAILABLE", error: "Для сохранения вариантов настройте Content Studio storage." };
  if (options.idempotencyKey !== undefined &&
      (options.idempotencyKey.trim().length < 8 || options.idempotencyKey.length > 200 ||
       !options.contentStore.findIdempotentDraft)) {
    return { status: "UNAVAILABLE", error: "Для пакетной генерации требуется поддержка безопасной идемпотентности." };
  }
  const verifiedFacts = input.facts.map(fact => {
    const check = factChecks.find(candidate => candidate.key === fact.key && String(candidate.value) === String(fact.value) && candidate.eligible);
    if (!check?.provenance) throw new Error("Не удалось восстановить проверенное происхождение факта " + fact.key);
    return { ...fact, provenance: check.provenance };
  });
  const verifiedInput = { ...input, facts: verifiedFacts };
  const passportIdForHash = isObject(raw) && typeof raw.passportId === "string" ? raw.passportId : null;
  const inputHash = createHash("sha256").update(JSON.stringify({
    propertyId: verifiedInput.property.id,
    passportId: passportIdForHash,
    facts: verifiedFacts,
    audience: verifiedInput.audience,
    city: verifiedInput.city,
    district: verifiedInput.district ?? null,
    maxTitleLength: verifiedInput.maxTitleLength,
    searchIntent: verifiedInput.searchIntent ?? null,
    propertyStatus: verifiedInput.property.status,
    model: options.modelName,
  })).digest("hex");
  if (options.idempotencyKey) {
    const previous = await options.contentStore.findIdempotentDraft!({
      idempotencyKey: options.idempotencyKey,
      inputSha256: inputHash,
      generatedByUserId: options.generatedByUserId,
      propertyId: verifiedInput.property.id,
      passportId: passportIdForHash ?? "",
      reviewedPassportFields: isObject(raw) ? raw : {},
      verifiedFacts,
    });
    if (previous) return { status: "GENERATED", response: previous };
  }
  if (!options.apiKeyConfigured) return { status: "UNAVAILABLE", error: "На сервере не задан OPENAI_API_KEY" };
  const variants = await createReviewedVariants(options.modelFactory(), verifiedInput);
  const generatedVersions = variants.map(({ angle, content }) => ({
    ...content,
    ...(options.idempotencyKey ? { id: deterministicUuid(options.idempotencyKey + ":" + inputHash + ":" + angle) } : {}),
    generator: { ...content.generator, provider: "openai", model: options.modelName, angle },
  }));
  const mediaRows = (await options.db.query("SELECT id FROM listing_media WHERE property_id=$1", [input.property.id])).rows;
  const textPassed = variants.some(variant => variant.content.complianceStatus === "PASSED");
  const blockers = [
    input.property.status !== "AVAILABLE" ? "property_availability_not_confirmed" : null,
    input.property.priceKopecks === undefined || input.property.priceKopecks <= 0 ? "price_missing" : null,
    !textPassed ? "text_not_passed" : null,
    mediaRows.length === 0 ? "photos_missing" : null,
  ].filter((value): value is string => value !== null);
  const response: ReviewedDraftResponse = {
    model: options.modelName,
    generatedAt: new Date().toISOString(),
    propertyId: input.property.id,
    saved: true,
    variants: variants.map(({ angle, content }, index) => ({
      id: generatedVersions[index]!.id, angle, title: content.title, description: content.description,
      complianceStatus: content.complianceStatus, critique: variants[index]!.critique,
      usedFacts: content.claims.map(claim => claim.claim),
    })),
    textPassed,
    preparationChecklist: {
      readyForEmployeeReview: blockers.length === 0,
      blockers,
      checks: { propertyStatus: input.property.status, pricePresent: input.property.priceKopecks !== undefined, textPassed, photoCount: mediaRows.length },
      note: "Это базовая проверка комплектности, а не подтверждение публикации или прохождения всех правил Avito. Финальная проверка сотрудником обязательна.",
    },
    note: "Черновики не публикуются. Перед публикацией обязательна проверка сотрудником.",
  };
  const passportId = isObject(raw) && typeof raw.passportId === "string" ? raw.passportId : undefined;
  const saved = await options.contentStore.saveDraft(
    verifiedInput.property,
    generatedVersions,
    { city: verifiedInput.city, district: verifiedInput.district, searchIntent: verifiedInput.searchIntent },
    {
      generatedByUserId: options.generatedByUserId,
      ...(passportId ? {
        passportId,
        reviewedPassportFields: isObject(raw) ? raw : {},
        verifiedFacts,
        strictExistingProperty: true,
      } : {}),
      model: options.modelName,
      inputSha256: inputHash,
      generatedVersionIds: generatedVersions.map(version => version.id),
      ...(options.idempotencyKey ? {
        idempotencyKey: options.idempotencyKey,
        resultPayload: response,
        ...(options.bulkPreparation ? { bulkPreparation: options.bulkPreparation } : {}),
      } : {}),
    },
  );
  response.saved = saved;
  if (options.idempotencyKey) {
    const canonical = await options.contentStore.findIdempotentDraft!({
      idempotencyKey: options.idempotencyKey,
      inputSha256: inputHash,
      generatedByUserId: options.generatedByUserId,
      propertyId: verifiedInput.property.id,
      passportId: passportId ?? "",
      reviewedPassportFields: isObject(raw) ? raw : {},
      verifiedFacts,
    });
    if (canonical) return { status: "GENERATED", response: canonical };
  }
  return { status: "GENERATED", response };
}