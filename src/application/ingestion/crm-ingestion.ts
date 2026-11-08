import { randomUUID } from "node:crypto";
import type { DealFinancialOutcome, LeadEvent, LeadStage, UUID } from "../../domain/model.js";

export interface CrmLeadRecord {
  sourceRecordId: string;
  /** Stable sourceRecordId of the originating CONTACT event; required for cohort-level pipeline attribution. */
  originatingContactSourceRecordId?: string;
  personKey: string;
  stage: LeadStage;
  occurredAt: string;
  propertyId?: UUID;
  listingId?: UUID;
  firstResponseSeconds?: number;
}

export interface CrmDealRecord {
  sourceRecordId: string;
  dealId: string;
  personKey: string;
  /** Stable sourceRecordId of the CRM lead that originated this deal. */
  leadSourceRecordId?: string;
  occurredAt: string;
  marginKopecks: number;
  revenueKopecks?: number;
  propertyId?: UUID;
  listingId?: UUID;
}

export interface CrmIngestionStore {
  saveBatch(input: {
    leads: readonly LeadEvent[];
    deals: readonly DealFinancialOutcome[];
    financialsCompleteThrough?: string;
    leadsCompleteThrough?: string;
  }): Promise<void>;
}

export interface CrmBatchPayload {
  leads?: readonly CrmLeadRecord[];
  deals?: readonly CrmDealRecord[];
  /** Asserted only by an export complete for all financial outcomes through this timestamp. */
  financialsCompleteThrough?: string;
  /** Asserted only by a CRM export complete for all lead events through this timestamp. */
  leadsCompleteThrough?: string;
}
export function parseCrmBatchPayload(value: unknown): CrmBatchPayload {
 if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("CRM batch must be a JSON object");
 const payload=value as Record<string,unknown>;
 if (payload.leads !== undefined && !Array.isArray(payload.leads)) throw new Error("CRM batch leads must be an array");
 if (payload.deals !== undefined && !Array.isArray(payload.deals)) throw new Error("CRM batch deals must be an array");
 const leadKeys = new Set(["sourceRecordId","originatingContactSourceRecordId","personKey","stage","occurredAt","propertyId","listingId","firstResponseSeconds"]);
 const dealKeys = new Set(["sourceRecordId","dealId","personKey","leadSourceRecordId","occurredAt","marginKopecks","revenueKopecks","propertyId","listingId"]);
 for (const [index, row] of (payload.leads ?? []).entries()) {
   if (row === null || typeof row !== "object" || Array.isArray(row)) throw new Error("CRM batch lead " + index + " must be an object");
   const extra = Object.keys(row as Record<string,unknown>).filter(key => !leadKeys.has(key));
   if (extra.length) throw new Error("CRM batch lead " + index + " contains unsupported fields: " + extra.join(", "));
 }
 for (const [index, row] of (payload.deals ?? []).entries()) {
   if (row === null || typeof row !== "object" || Array.isArray(row)) throw new Error("CRM batch deal " + index + " must be an object");
   const extra = Object.keys(row as Record<string,unknown>).filter(key => !dealKeys.has(key));
   if (extra.length) throw new Error("CRM batch deal " + index + " contains unsupported fields: " + extra.join(", "));
 }
 const unknown=Object.keys(payload).filter(key=>!["leads","deals","financialsCompleteThrough","leadsCompleteThrough"].includes(key));
 if (unknown.length) throw new Error("CRM batch contains unsupported top-level fields: "+unknown.join(", "));
 if (payload.financialsCompleteThrough !== undefined &&
     (typeof payload.financialsCompleteThrough !== "string" || !Number.isFinite(Date.parse(payload.financialsCompleteThrough)))) {
   throw new Error("CRM batch financialsCompleteThrough must be a valid timestamp");
 }
 if (payload.leadsCompleteThrough !== undefined &&
     (typeof payload.leadsCompleteThrough !== "string" || !Number.isFinite(Date.parse(payload.leadsCompleteThrough)))) {
   throw new Error("CRM batch leadsCompleteThrough must be a valid timestamp");
 }
 return {
   ...(payload.leads===undefined?{}:{leads:payload.leads as CrmLeadRecord[]}),
   ...(payload.deals===undefined?{}:{deals:payload.deals as CrmDealRecord[]}),
   ...(payload.financialsCompleteThrough===undefined?{}:{financialsCompleteThrough:payload.financialsCompleteThrough as string}),
   ...(payload.leadsCompleteThrough===undefined?{}:{leadsCompleteThrough:payload.leadsCompleteThrough as string}),
 };
}
const stages = new Set<LeadStage>(["CONTACT","QUALIFIED","VIEWING","RESERVATION","DEAL","LOST"]);

function requiredText(value: string, field: string): void {
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(field + " is required");
}

function validTimestamp(value: string, field: string): void {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) throw new Error(field + " must be a valid timestamp");
}

function validOptionalUuid(value: string | undefined, field: string): void {
  if (value !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error(field + " must be a UUID");
  }
}

function assertUniqueSourceIds<T extends {sourceRecordId:string}>(records: readonly T[], kind: string): void {
  const seen = new Set<string>();
  for (const record of records) {
    requiredText(record.sourceRecordId, kind + ".sourceRecordId");
    if (seen.has(record.sourceRecordId)) throw new Error("duplicate " + kind + " sourceRecordId in batch");
    seen.add(record.sourceRecordId);
  }
}

export async function ingestCrmBatch(input: {
  store: CrmIngestionStore;
  leads?: readonly CrmLeadRecord[];
  deals?: readonly CrmDealRecord[];
  financialsCompleteThrough?: string;
  leadsCompleteThrough?: string;
}): Promise<{leadsReceived:number;dealsReceived:number;financialsWatermarkUpdated:boolean;leadsWatermarkUpdated:boolean}> {
  const leadsInput = input.leads ?? [];
  const dealsInput = input.deals ?? [];
  if (input.financialsCompleteThrough !== undefined) validTimestamp(input.financialsCompleteThrough, "financialsCompleteThrough");
  if (input.leadsCompleteThrough !== undefined) validTimestamp(input.leadsCompleteThrough, "leadsCompleteThrough");
  assertUniqueSourceIds(leadsInput, "lead");
  assertUniqueSourceIds(dealsInput, "deal");
  const dealIds = new Set<string>();
  for (const deal of dealsInput) {
    requiredText(deal.dealId, "deal.dealId");
    if (dealIds.has(deal.dealId)) throw new Error("duplicate dealId in CRM batch");
    dealIds.add(deal.dealId);
  }

  const leads: LeadEvent[] = leadsInput.map((record) => {
    requiredText(record.personKey, "lead.personKey");
    if (record.originatingContactSourceRecordId !== undefined) {
      requiredText(record.originatingContactSourceRecordId, "lead.originatingContactSourceRecordId");
      if (record.stage === "CONTACT") throw new Error("lead CONTACT event cannot reference another originating CONTACT");
      if (record.originatingContactSourceRecordId === record.sourceRecordId) throw new Error("lead event cannot originate from itself");
    }
    validTimestamp(record.occurredAt, "lead.occurredAt");
    validOptionalUuid(record.propertyId, "lead.propertyId");
    validOptionalUuid(record.listingId, "lead.listingId");
    if (!stages.has(record.stage)) throw new Error("lead.stage is invalid");
    if (record.firstResponseSeconds !== undefined && (!Number.isSafeInteger(record.firstResponseSeconds) || record.firstResponseSeconds < 0)) {
      throw new Error("lead.firstResponseSeconds must be a non-negative safe integer");
    }
    return {
      id: randomUUID(), personKey:record.personKey, stage:record.stage, occurredAt:new Date(record.occurredAt).toISOString(),
      source:"crm", sourceRecordId:record.sourceRecordId,
      ...(record.originatingContactSourceRecordId ? {originatingContactSourceRecordId:record.originatingContactSourceRecordId} : {}),
      ...(record.propertyId ? {propertyId:record.propertyId} : {}),
      ...(record.listingId ? {listingId:record.listingId} : {}),
      ...(record.firstResponseSeconds === undefined ? {} : {firstResponseSeconds:record.firstResponseSeconds}),
    };
  });

  const deals: DealFinancialOutcome[] = dealsInput.map((record) => {
    requiredText(record.dealId, "deal.dealId");
    requiredText(record.personKey, "deal.personKey");
    if (record.leadSourceRecordId !== undefined) requiredText(record.leadSourceRecordId, "deal.leadSourceRecordId");
    validTimestamp(record.occurredAt, "deal.occurredAt");
    validOptionalUuid(record.propertyId, "deal.propertyId");
    validOptionalUuid(record.listingId, "deal.listingId");
    if (!Number.isSafeInteger(record.marginKopecks)) throw new Error("deal.marginKopecks must be a safe integer");
    if (record.revenueKopecks !== undefined && (!Number.isSafeInteger(record.revenueKopecks) || record.revenueKopecks < 0)) {
      throw new Error("deal.revenueKopecks must be a non-negative safe integer");
    }
    return {
      id:randomUUID(), dealId:record.dealId, personKey:record.personKey,
      ...(record.leadSourceRecordId ? {leadSourceRecordId:record.leadSourceRecordId} : {}),
      marginKopecks:record.marginKopecks, occurredAt:new Date(record.occurredAt).toISOString(),
      source:"crm", sourceRecordId:record.sourceRecordId,
      ...(record.propertyId ? {propertyId:record.propertyId} : {}),
      ...(record.listingId ? {listingId:record.listingId} : {}),
      ...(record.revenueKopecks === undefined ? {} : {revenueKopecks:record.revenueKopecks}),
    };
  });

  if (leads.length === 0 && deals.length === 0 && input.financialsCompleteThrough === undefined && input.leadsCompleteThrough === undefined) {
    return {leadsReceived:0,dealsReceived:0,financialsWatermarkUpdated:false,leadsWatermarkUpdated:false};
  }
  await input.store.saveBatch({
    leads, deals,
    ...(input.financialsCompleteThrough === undefined ? {} : {financialsCompleteThrough:new Date(input.financialsCompleteThrough).toISOString()}),
    ...(input.leadsCompleteThrough === undefined ? {} : {leadsCompleteThrough:new Date(input.leadsCompleteThrough).toISOString()}),
  });
  return {leadsReceived:leads.length,dealsReceived:deals.length,financialsWatermarkUpdated:input.financialsCompleteThrough !== undefined,leadsWatermarkUpdated:input.leadsCompleteThrough !== undefined};
}
