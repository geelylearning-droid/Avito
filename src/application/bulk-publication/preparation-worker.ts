import { BulkPreparationAuthorizationError, BulkPreparationHeartbeatError, BulkPreparationIdentityConflictError, BulkPreparationLeaseLostError, type BulkPreparationPersistenceContext } from "./preparation-contract.js";
import {
  generateReviewedDraft,
  type ReviewedDraftContentStore,
  type ReviewedDraftGenerationResult,
} from "../content/reviewed-draft-service.js";
import type { CopywriterModel } from "../content/ai-copywriter.js";
import type { BulkPreparationItem, ClaimedBulkPreparationChunk, BulkPreparationItemCompletion } from "../../infrastructure/db/postgres-bulk-publication-preparation-store.js";

export interface BulkPreparationWorkerStore {
  listRunnableBatches(limit?: number): Promise<Array<{ batchId: string; userId: string }>>;
  claimNextChunk(input: { batchId: string; userId: string; chunkSize?: number; leaseSeconds?: number }): Promise<ClaimedBulkPreparationChunk | undefined>;
  heartbeatLease(input: {
    batchId: string;
    userId: string;
    leaseToken: string;
    itemIds: readonly string[];
    leaseSeconds?: number;
  }): Promise<{ leaseExpiresAt: string; renewedItems: number }>;
  completeChunk(input: {
    batchId: string;
    userId: string;
    leaseToken: string;
    results: readonly BulkPreparationItemCompletion[];
  }): Promise<{ completedItems: number; nextSequence: number; status: string }>;
}

export interface BulkPreparationIdentity {
  propertyId: string;
  passportId: string;
  city?: string;
  district?: string;
  audience?: string;
}

/**
 * The resolver is intentionally injected. Production identity must come from an
 * authoritative agency inventory contract; tests may inject deterministic fixtures.
 */
export interface BulkPreparationIdentityResolver {
  resolve(sourceNamespace: string, sourceId: string, item: BulkPreparationItem): Promise<BulkPreparationIdentity | undefined>;
}

export interface BulkPreparationIdentityBinder {
  bind(
    context: BulkPreparationPersistenceContext,
    identity: BulkPreparationIdentity,
    sourceIdentity: { sourceNamespace: string; sourceId: string },
  ): Promise<void>;
}

export interface ReviewedDraftBatchProcessorOptions {
  db: { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> };
  contentStore: ReviewedDraftContentStore;
  modelFactory: () => CopywriterModel;
  apiKeyConfigured: boolean;
  modelName: string;
  identityResolver: BulkPreparationIdentityResolver;
  identityBinder: BulkPreparationIdentityBinder;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function textValue(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") return undefined;
  return String(value);
}

function issue(code: string, message: string): { code: string; message: string } {
  return { code, message };
}

/** Reuses the exact reviewed-draft service and its passport/PKP gates for each item. */
export function createReviewedDraftBatchItemProcessor(options: ReviewedDraftBatchProcessorOptions) {
  return async function processItem(batchId: string, userId: string, item: BulkPreparationItem, leaseContext?: BulkPreparationPersistenceContext): Promise<BulkPreparationItemCompletion> {
    if (item.mappingStatus !== "APPLIED" || item.sourceStatus !== "NEEDS_REVIEW") {
      return {
        itemId: item.id,
        status: "BLOCKED",
        errorCode: "MAPPING_NOT_REVIEWABLE",
        issues: [issue("mapping_not_reviewable", "Для подготовки требуется успешно применённое сопоставление; исходные значения не считаются подтверждёнными фактами.")],
      };
    }
    // UPDATE_CANDIDATE requires a separately reviewed inventory reconciliation.
    // Until that gate exists, only genuinely new CREATE rows may enter preparation.
    if (item.action !== "CREATE") {
      return {
        itemId: item.id,
        status: "BLOCKED",
        errorCode: "INVENTORY_RECONCILIATION_REQUIRED",
        issues: [issue("inventory_reconciliation_required", "Обновление существующего объекта или повторная запись требует отдельной сверки с подтверждённым реестром агентства.")],
      };
    }
    if (item.mappingSnapshotVerified !== true || !item.sourceNamespace?.trim()) {
      return {
        itemId:item.id,status:"BLOCKED",errorCode:"MAPPING_SNAPSHOT_INVALID",
        issues:[issue("mapping_snapshot_invalid","Не удалось подтвердить неизменяемый снимок сопоставления и его source namespace.")],
      };
    }
    const sourceId = textValue(item.sourceId);
    const mappedSourceId = textValue(item.mappedFields.sourceId);
    if (!sourceId || !mappedSourceId) {
      return {
        itemId: item.id,status:"BLOCKED",errorCode:"SOURCE_ID_MISSING",
        issues:[issue("source_id_missing","Не найден стабильный идентификатор исходного объекта в исходной и сопоставленной записи.")],
      };
    }
    if (sourceId !== mappedSourceId) {
      return {
        itemId: item.id,status:"BLOCKED",errorCode:"SOURCE_ID_MISMATCH",
        issues:[issue("source_id_mismatch","Исходный source ID не совпадает с source ID в применённом сопоставлении.")],
      };
    }
    const identity = await options.identityResolver.resolve(item.sourceNamespace, sourceId, item);
    if (!identity || !UUID.test(identity.propertyId) || !UUID.test(identity.passportId)) {
      return {
        itemId:item.id,status:"BLOCKED",errorCode:"PROPERTY_IDENTITY_UNRESOLVED",
        issues:[issue("property_identity_unresolved","Стабильный source ID не сопоставлен ровно с одним объектом и проверенным паспортом.")],
      };
    }
    if (!leaseContext) {
      return {
        itemId:item.id,status:"BLOCKED",errorCode:"PREPARATION_LEASE_REQUIRED",
        issues:[issue("preparation_lease_required","Для подготовки требуется действующий batch lease и item claim.")],
      };
    }
    try {
      await options.identityBinder.bind(leaseContext,identity,{
        sourceNamespace:item.sourceNamespace,sourceId,
      });
    } catch (error) {
      if (error instanceof BulkPreparationLeaseLostError) throw error;
      if (error instanceof BulkPreparationAuthorizationError) {
        return {
          itemId:item.id,status:"BLOCKED",errorCode:"EMPLOYEE_AUTHORIZATION_REVOKED",
          issues:[issue("employee_authorization_revoked",error.message.slice(0,500))],
        };
      }
      if (error instanceof BulkPreparationIdentityConflictError) {
        return {
          itemId:item.id,status:"BLOCKED",errorCode:"PROPERTY_IDENTITY_CONFLICT",
          issues:[issue("property_identity_conflict",error.message.slice(0,500))],
        };
      }
      throw error;
    }

    const mapped = item.mappedFields;
    if (textValue(mapped.propertyType) !== "apartment") {
      return {
        itemId:item.id,status:"BLOCKED",errorCode:"UNSUPPORTED_PROPERTY_TYPE",
        issues:[issue("unsupported_property_type","Текущий общий генератор этого сценария поддерживает только явно сопоставленный тип apartment.")],
      };
    }
    const priceKopecks = Number(mapped.priceKopecks);
    const raw: Record<string, unknown> = {
      propertyId: identity.propertyId,
      passportId: identity.passportId,
      audience: identity.audience ?? "Покупатели квартир",
      city: identity.city ?? "",
      district: identity.district ?? "",
      maxTitleLength: 50,
      // Availability from an imported mapping is not independently reviewed.
      // Keep it UNKNOWN until the inventory/status evidence gate is implemented.
      status: "UNKNOWN",
    };
    const assign = (source: string, target: string): void => {
      const value = textValue(mapped[source]);
      if (value !== undefined) raw[target] = value;
    };
    assign("rooms","rooms");
    assign("areaM2","area");
    assign("complex","complex");
    assign("address","address");
    assign("floor","floor");
    assign("floorsTotal","floorsTotal");
    assign("kitchenAreaM2","kitchenArea");
    if (Number.isSafeInteger(priceKopecks) && priceKopecks > 0) raw.price = String(priceKopecks / 100);

    let result: ReviewedDraftGenerationResult;
    try {
      result = await generateReviewedDraft({
        db: options.db,
        contentStore: options.contentStore,
        modelFactory: options.modelFactory,
        apiKeyConfigured: options.apiKeyConfigured,
        modelName: options.modelName,
        generatedByUserId: userId,
        raw,
        idempotencyKey: "bulk-preparation:" + batchId + ":" + item.id,
        bulkPreparation: leaseContext,
      });
    } catch (error) {
      if (error instanceof BulkPreparationLeaseLostError) throw error;
      const message = error instanceof Error ? error.message : "Ошибка подготовки объекта.";
      const passportGate = error instanceof Error && error.name === "PassportReviewError";
      const authorizationRevoked = error instanceof Error && error.name === "BulkPreparationAuthorizationError";
      return {
        itemId:item.id,
        status:passportGate || authorizationRevoked ? "BLOCKED" : "FAILED",
        errorCode:authorizationRevoked ? "EMPLOYEE_AUTHORIZATION_REVOKED" : passportGate ? "PASSPORT_REVIEW_REQUIRED" : "DRAFT_GENERATION_FAILED",
        issues:[issue(authorizationRevoked ? "employee_authorization_revoked" : passportGate ? "passport_review_required" : "draft_generation_failed",message.slice(0,500))],
      };
    }
    if (result.status === "BLOCKED") {
      return {
        itemId:item.id,status:"BLOCKED",errorCode:"FACT_VERIFICATION_BLOCKED",
        issues:result.factVerification.blockedClaims.map(claim => issue(
          "fact_not_verified",
          claim.key + ": " + claim.reasons.join(","),
        )),
      };
    }
    if (result.status === "UNAVAILABLE") {
      return {
        itemId:item.id,status:"FAILED",errorCode:"DRAFT_GENERATION_UNAVAILABLE",
        issues:[issue("draft_generation_unavailable",result.error)],
      };
    }
    return {
      itemId:item.id,
      status:"GENERATED_NEEDS_REVIEW",
      result:result.response as unknown as Record<string,unknown>,
      issues:[issue("employee_review_required","Черновики созданы, но все факты и тексты требуют проверки сотрудником. Публикация не выполнялась.")],
    };
  };
}

export interface BulkPreparationWorkerResult {
  processedChunks: number;
  processedItems: number;
  generatedItems: number;
  blockedItems: number;
  failedItems: number;
  completedBatches: number;
  remainingWork: boolean;
}

function startChunkLeaseHeartbeat(
  store: BulkPreparationWorkerStore,
  input: { batchId: string; userId: string; leaseToken: string; itemIds: readonly string[]; leaseSeconds: number; intervalMs: number },
): { race<T>(work: Promise<T>): Promise<T>; stop(): Promise<void> } {
  let stopped = false;
  let failure: unknown;
  let pending: Promise<void> | undefined;
  let rejectFailure: ((error: unknown) => void) | undefined;
  const failed = new Promise<never>((_resolve,reject) => { rejectFailure = reject; });
  void failed.catch(() => undefined);
  const timer = setInterval(() => {
    if (stopped || pending) return;
    pending = store.heartbeatLease({
      batchId:input.batchId,userId:input.userId,leaseToken:input.leaseToken,
      itemIds:input.itemIds,leaseSeconds:input.leaseSeconds,
    }).then(() => undefined).catch(error => {
      failure = error instanceof BulkPreparationLeaseLostError || error instanceof BulkPreparationHeartbeatError
        ? error
        : new BulkPreparationHeartbeatError("Bulk preparation heartbeat failed; chunk completion is fenced.",{cause:error});
      stopped = true;
      clearInterval(timer);
      rejectFailure?.(failure);
    }).finally(() => { pending = undefined; });
  },input.intervalMs);
  return {
    race<T>(work: Promise<T>): Promise<T> {
      return Promise.race([work,failed]);
    },
    async stop(): Promise<void> {
      stopped = true;
      clearInterval(timer);
      if (pending) await pending;
      if (failure) throw failure;
    },
  };
}

/** One-shot bounded worker. It processes no more than the configured item/chunk limits. */
export async function runBulkPreparationWorkerOnce(
  store: BulkPreparationWorkerStore,
  processItem: (batchId: string, userId: string, item: BulkPreparationItem, leaseContext: BulkPreparationPersistenceContext) => Promise<BulkPreparationItemCompletion>,
  options: { batchLimit?: number; maxChunks?: number; chunkSize?: number; leaseSeconds?: number; heartbeatIntervalMs?: number } = {},
): Promise<BulkPreparationWorkerResult> {
  const batchLimit = options.batchLimit ?? 10;
  const maxChunks = options.maxChunks ?? 10;
  const chunkSize = options.chunkSize ?? 10;
  const leaseSeconds = options.leaseSeconds ?? 300;
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? 30_000;
  if (!Number.isInteger(batchLimit) || batchLimit < 1 || batchLimit > 50) throw new Error("batchLimit must be between 1 and 50.");
  if (!Number.isInteger(maxChunks) || maxChunks < 1 || maxChunks > 500) throw new Error("maxChunks must be between 1 and 500.");
  if (!Number.isInteger(chunkSize) || chunkSize < 1 || chunkSize > 100) throw new Error("chunkSize must be between 1 and 100.");
  if (!Number.isInteger(leaseSeconds) || leaseSeconds < 30 || leaseSeconds > 900) throw new Error("leaseSeconds must be between 30 and 900.");
  if (!Number.isInteger(heartbeatIntervalMs) || heartbeatIntervalMs < 1 || heartbeatIntervalMs >= leaseSeconds*1000) throw new Error("heartbeatIntervalMs must be positive and shorter than the lease.");
  const batches = await store.listRunnableBatches(batchLimit);
  const result: BulkPreparationWorkerResult = {
    processedChunks:0,processedItems:0,generatedItems:0,blockedItems:0,failedItems:0,completedBatches:0,remainingWork:false,
  };
  for (const batch of batches) {
    while (result.processedChunks < maxChunks) {
      const chunk = await store.claimNextChunk({
        batchId:batch.batchId,userId:batch.userId,chunkSize,leaseSeconds,
      });
      if (!chunk) break;
      const outcomes: BulkPreparationItemCompletion[] = [];
      const heartbeat = startChunkLeaseHeartbeat(store,{
        batchId:batch.batchId,userId:batch.userId,leaseToken:chunk.leaseToken,
        itemIds:chunk.items.map(item=>item.id),leaseSeconds,intervalMs:heartbeatIntervalMs,
      });
      try {
        let authorizationRevoked = false;
        for (const item of chunk.items) {
          let outcome: BulkPreparationItemCompletion;
          if (authorizationRevoked) {
            outcome = {
              itemId:item.id,status:"BLOCKED",errorCode:"EMPLOYEE_AUTHORIZATION_REVOKED",
              issues:[issue("employee_authorization_revoked","Подготовка остановлена: актуальные права сотрудника не подтверждены.")],
            };
          } else {
            try {
              outcome = await heartbeat.race(processItem(batch.batchId,batch.userId,item,{
                batchId:batch.batchId,itemId:item.id,userId:batch.userId,
                batchLeaseToken:chunk.leaseToken,itemClaimToken:item.claimToken ?? chunk.leaseToken,
              }));
            } catch (error) {
              if (error instanceof BulkPreparationLeaseLostError || error instanceof BulkPreparationHeartbeatError) throw error;
              outcome = {
                itemId:item.id,status:"FAILED",errorCode:"UNHANDLED_PREPARATION_ERROR",
                issues:[issue("unhandled_preparation_error",error instanceof Error ? error.message.slice(0,500) : "Unknown preparation error.")],
              };
            }
          }
          if (outcome.errorCode === "EMPLOYEE_AUTHORIZATION_REVOKED") authorizationRevoked = true;
          outcomes.push(outcome);
          result.processedItems += 1;
          if (outcome.status === "GENERATED_NEEDS_REVIEW") result.generatedItems += 1;
          else if (outcome.status === "BLOCKED") result.blockedItems += 1;
          else result.failedItems += 1;
        }
        await heartbeat.stop();
      } catch (error) {
        await heartbeat.stop().catch(() => undefined);
        throw error;
      }
      const completed = await store.completeChunk({
        batchId:batch.batchId,userId:batch.userId,leaseToken:chunk.leaseToken,results:outcomes,
      });
      result.processedChunks += 1;
      if (completed.status === "COMPLETED") {
        result.completedBatches += 1;
        break;
      }
    }
    if (result.processedChunks >= maxChunks) {
      result.remainingWork = (await store.listRunnableBatches(batchLimit)).length > 0;
      break;
    }
  }
  return result;
}