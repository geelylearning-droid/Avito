export interface AvitoVasPrice { slug:string; priceRub:number; priceOldRub:number|null; }
export interface AvitoVasSticker { id:number; title:string; description:string; }
export interface AvitoVasPriceItem { itemId:number; services:AvitoVasPrice[]; stickers:AvitoVasSticker[]; }
export interface AvitoVasPrices { userId:number; items:AvitoVasPriceItem[]; }

export interface AvitoCpxBudgetValue {
  valuePenny: number;
  minForecast: number;
  maxForecast: number;
  compare: number;
}

export interface AvitoCpxBid {
  valuePenny: number;
  minForecast: number;
  maxForecast: number;
  compare: number;
}

export interface AvitoCpxManualPromotion {
  bidPenny: number | null;
  limitPenny: number | null;
}

export interface AvitoCpxAutoPromotion {
  budgetPenny: number | null;
  budgetType: string | null;
}

export interface AvitoCpxBidInfo {
  itemId: number;
  actionTypeId: number;
  selectedType: "manual" | "auto" | string;
  manual: {
    bidPenny: number | null;
    limitPenny: number | null;
    minBidPenny: number;
    maxBidPenny: number;
    minLimitPenny: number;
    maxLimitPenny: number;
    recBidPenny: number;
    bids: AvitoCpxBid[];
  } | null;
  auto: {
    budgetPenny: number | null;
    budgetType: string | null;
    minBudgetPenny: number;
    maxBudgetPenny: number;
    dailyBudget: AvitoCpxBudgetValue;
    weeklyBudget: AvitoCpxBudgetValue;
    monthlyBudget: AvitoCpxBudgetValue;
  } | null;
  raw: Readonly<Record<string, unknown>>;
}

export interface AvitoCpxPromotionItem {
  itemId: number;
  actionTypeId: number;
  manualPromotion: AvitoCpxManualPromotion | null;
  autoPromotion: AvitoCpxAutoPromotion | null;
}

export interface AvitoCpxPromotions {
  items: AvitoCpxPromotionItem[];
  raw: Readonly<Record<string, unknown>>;
}

import type { AvitoConfig } from "./config.js";
import { AvitoOAuthClient } from "./oauth.js";
import { normalizeItemStatsV2, type AvitoItemMetric } from "./stats.js";
import { AvitoIntegrationError } from "./types.js";
import type { InventoryPage, InventorySource } from "../../application/ingestion/inventory-sync.js";

import {
  parseAvitoAutoloadCategoryFields,
  parseAvitoAutoloadCategoryTree,
  resolveAvitoAutoloadCategorySlug,
  type AvitoAutoloadCategory,
  type AvitoAutoloadCategoryFields,
} from "./autoload-category-schema.js";

type Sleep = (ms: number) => Promise<void>;
type Now = () => number;

export type AvitoAutoloadUploadStatus = "processing" | "success" | "success_warning" | "error";
export type AvitoAutoloadItemStatus = "active" | "old" | "blocked" | "rejected" | "archived" | "removed";
export type AvitoAutoloadMessageType = "error" | "warning" | "alarm" | "info";

export interface AvitoAutoloadSection {
  count: number;
  slug: string;
  title: string;
  sections?: AvitoAutoloadSection[];
}
export interface AvitoAutoloadUpload {
  uploadId: number;
  stats: AvitoAutoloadSection;
  events: Array<{ code: number; type: string; description: string }>;
  feedUrls: Array<{ name: string; url: string }>;
  source: string | null;
  startedAt: string | null;
  status: AvitoAutoloadUploadStatus | null;
  raw: Readonly<Record<string, unknown>>;
}
export interface AvitoAutoloadItemMessage {
  code: number;
  title: string;
  description: string;
  type: AvitoAutoloadMessageType;
  updatedAt: string;
}
export interface AvitoAutoloadItem {
  adId: string;
  section: { slug: string; title: string };
  messages: AvitoAutoloadItemMessage[];
  avitoDateEnd: string | null;
  avitoId: number | null;
  avitoStatus: AvitoAutoloadItemStatus | null;
  feedName: string | null;
  url: string | null;
  raw: Readonly<Record<string, unknown>>;
}
export interface AvitoAutoloadPagination {
  page: number;
  pages: number;
  perPage: number;
  total: number;
}
export interface AvitoAutoloadUploadsPage {
  uploads: AvitoAutoloadUpload[];
  meta: AvitoAutoloadPagination;
}
export interface AvitoAutoloadItemsPage {
  items: AvitoAutoloadItem[];
  meta: AvitoAutoloadPagination;
}
export interface AvitoAutoloadUploadsQuery {
  perPage?: number;
  page?: number;
  dateFrom?: string;
  dateTo?: string;
}
export interface AvitoAutoloadItemsQuery {
  query?: string;
  sections?: string;
  perPage?: number;
  page?: number;
}

function autoloadRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new AvitoIntegrationError("Invalid Autoload " + label, "CONTRACT");
  }
  return value as Record<string, unknown>;
}
function autoloadString(value: unknown, label: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new AvitoIntegrationError("Invalid Autoload " + label, "CONTRACT");
  }
  return value;
}
function autoloadInteger(value: unknown, label: string, minimum = 0): number {
  if (!Number.isSafeInteger(value) || (value as number) < minimum) {
    throw new AvitoIntegrationError("Invalid Autoload " + label, "CONTRACT");
  }
  return value as number;
}
function autoloadNullableString(value: unknown, label: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") {
    throw new AvitoIntegrationError("Invalid Autoload " + label, "CONTRACT");
  }
  return value;
}
function autoloadDate(value: unknown, label: string): string {
  const text = autoloadString(value, label);
  if (!Number.isFinite(Date.parse(text))) {
    throw new AvitoIntegrationError("Invalid Autoload " + label, "CONTRACT");
  }
  return text;
}
function parseAutoloadSection(value: unknown, depth = 0): AvitoAutoloadSection {
  const raw = autoloadRecord(value, "section");
  const section: AvitoAutoloadSection = {
    count: autoloadInteger(raw.count, "section.count"),
    slug: autoloadString(raw.slug, "section.slug"),
    title: autoloadString(raw.title, "section.title"),
  };
  if (depth < 2) {
    if (!Array.isArray(raw.sections)) {
      throw new AvitoIntegrationError("Invalid Autoload section.sections", "CONTRACT");
    }
    section.sections = raw.sections.map((item) => parseAutoloadSection(item, depth + 1));
  }
  return section;
}
function parseAutoloadUpload(value: unknown): AvitoAutoloadUpload {
  const raw = autoloadRecord(value, "upload");
  const statusValue = raw.status;
  const allowedStatuses: AvitoAutoloadUploadStatus[] = ["processing", "success", "success_warning", "error"];
  if (statusValue !== undefined && statusValue !== null &&
      (typeof statusValue !== "string" || !allowedStatuses.includes(statusValue as AvitoAutoloadUploadStatus))) {
    throw new AvitoIntegrationError("Unknown Autoload upload status", "CONTRACT");
  }
  if (!Array.isArray(raw.events) || !Array.isArray(raw.feed_urls)) {
    throw new AvitoIntegrationError("Invalid Autoload upload events/feed_urls", "CONTRACT");
  }
  const events = raw.events.map((entry) => {
    const event = autoloadRecord(entry, "upload event");
    return {
      code: autoloadInteger(event.code, "event.code"),
      type: autoloadString(event.type, "event.type"),
      description: autoloadString(event.description, "event.description"),
    };
  });
  const feedUrls = raw.feed_urls.map((entry) => {
    const feed = autoloadRecord(entry, "feed URL");
    return {
      name: autoloadString(feed.name, "feed_url.name"),
      url: autoloadString(feed.url, "feed_url.url"),
    };
  });
  return {
    uploadId: autoloadInteger(raw.upload_id, "upload_id", 1),
    stats: parseAutoloadSection(raw.stats),
    events,
    feedUrls,
    source: autoloadNullableString(raw.source, "source"),
    startedAt: raw.started_at === undefined || raw.started_at === null ? null : autoloadDate(raw.started_at, "started_at"),
    status: statusValue === undefined || statusValue === null ? null : statusValue as AvitoAutoloadUploadStatus,
    raw: Object.freeze({ ...raw }),
  };
}
function parseAutoloadItem(value: unknown): AvitoAutoloadItem {
  const raw = autoloadRecord(value, "item");
  const sectionRaw = autoloadRecord(raw.section, "item.section");
  if (!Array.isArray(raw.messages)) throw new AvitoIntegrationError("Invalid Autoload item.messages", "CONTRACT");
  const allowedStatuses: AvitoAutoloadItemStatus[] = ["active", "old", "blocked", "rejected", "archived", "removed"];
  const allowedMessageTypes: AvitoAutoloadMessageType[] = ["error", "warning", "alarm", "info"];
  const avitoStatus = raw.avito_status;
  if (avitoStatus !== undefined && avitoStatus !== null &&
      (typeof avitoStatus !== "string" || !allowedStatuses.includes(avitoStatus as AvitoAutoloadItemStatus))) {
    throw new AvitoIntegrationError("Unknown Autoload Avito item status", "CONTRACT");
  }
  const avitoId = raw.avito_id;
  if (avitoId !== undefined && avitoId !== null) autoloadInteger(avitoId, "avito_id", 1);
  const messages = raw.messages.map((entry) => {
    const message = autoloadRecord(entry, "item message");
    if (typeof message.type !== "string" || !allowedMessageTypes.includes(message.type as AvitoAutoloadMessageType)) {
      throw new AvitoIntegrationError("Unknown Autoload item message type", "CONTRACT");
    }
    return {
      code: autoloadInteger(message.code, "message.code"),
      title: autoloadString(message.title, "message.title"),
      description: autoloadString(message.description, "message.description"),
      type: message.type as AvitoAutoloadMessageType,
      updatedAt: autoloadDate(message.updated_at, "message.updated_at"),
    };
  });
  return {
    adId: autoloadString(raw.ad_id, "ad_id"),
    section: {
      slug: autoloadString(sectionRaw.slug, "item.section.slug"),
      title: autoloadString(sectionRaw.title, "item.section.title"),
    },
    messages,
    avitoDateEnd: raw.avito_date_end === undefined || raw.avito_date_end === null ? null : autoloadDate(raw.avito_date_end, "avito_date_end"),
    avitoId: avitoId === undefined || avitoId === null ? null : avitoId as number,
    avitoStatus: avitoStatus === undefined || avitoStatus === null ? null : avitoStatus as AvitoAutoloadItemStatus,
    feedName: autoloadNullableString(raw.feed_name, "feed_name"),
    url: autoloadNullableString(raw.url, "url"),
    raw: Object.freeze({ ...raw }),
  };
}
function parseAutoloadPagination(value: unknown): AvitoAutoloadPagination {
  const raw = autoloadRecord(value, "pagination");
  const page = autoloadInteger(raw.page, "pagination.page", 1);
  const pages = autoloadInteger(raw.pages, "pagination.pages");
  const perPage = autoloadInteger(raw.perPage, "pagination.perPage", 1);
  const total = autoloadInteger(raw.total, "pagination.total");
  if (pages > 0 && page > pages) throw new AvitoIntegrationError("Autoload pagination page exceeds pages", "CONTRACT");
  return { page, pages, perPage, total };
}
function parseAutoloadUploadsPage(value: unknown): AvitoAutoloadUploadsPage {
  const raw = autoloadRecord(value, "uploads page");
  if (!Array.isArray(raw.uploads)) throw new AvitoIntegrationError("Invalid Autoload uploads array", "CONTRACT");
  return { uploads: raw.uploads.map(parseAutoloadUpload), meta: parseAutoloadPagination(raw.meta) };
}
function parseAutoloadItemsPage(value: unknown): AvitoAutoloadItemsPage {
  const raw = autoloadRecord(value, "items page");
  if (!Array.isArray(raw.items)) throw new AvitoIntegrationError("Invalid Autoload items array", "CONTRACT");
  return { items: raw.items.map(parseAutoloadItem), meta: parseAutoloadPagination(raw.meta) };
}
function autoloadPageSize(value: number | undefined, fallback: number, maximum: number, label: string): number {
  const result = value ?? fallback;
  if (!Number.isSafeInteger(result) || result < 1 || result > maximum) {
    throw new AvitoIntegrationError("Autoload " + label + " must be between 1 and " + maximum, "CONTRACT");
  }
  return result;
}
function autoloadPage(value: number | undefined): number {
  const result = value ?? 1;
  if (!Number.isSafeInteger(result) || result < 1) throw new AvitoIntegrationError("Autoload page must be a positive integer", "CONTRACT");
  return result;
}
function autoloadDateFilter(value: string | undefined, label: string): string | undefined {
  if (value === undefined) return undefined;
  const rfc3339 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
  if (!rfc3339.test(value) || !Number.isFinite(Date.parse(value))) {
    throw new AvitoIntegrationError("Autoload " + label + " must be an RFC3339 date-time with timezone", "CONTRACT");
  }
  return value;
}


export class AvitoReadOnlyApi implements InventorySource {
  private readonly oauth: AvitoOAuthClient;
  private readonly sleepImpl: Sleep;
  private readonly nowImpl: Now;
  private statsGate: Promise<void> = Promise.resolve();
  private statsNextAllowedAt = 0;

  constructor(
    private readonly config: AvitoConfig,
    private readonly fetchImpl: typeof fetch = fetch,
    sleepImpl: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    nowImpl: Now = () => Date.now(),
  ) {
    this.oauth = new AvitoOAuthClient(config, fetchImpl);
    this.sleepImpl = sleepImpl;
    this.nowImpl = nowImpl;
  }

  private async waitForStatsSlot(): Promise<void> {
    const previous = this.statsGate;
    let release!: () => void;
    this.statsGate = new Promise<void>((resolve) => {
      release = resolve;
    });

    await previous;
    try {
      const waitMs = Math.max(0, this.statsNextAllowedAt - this.nowImpl());
      if (waitMs > 0) await this.sleepImpl(waitMs);
      this.statsNextAllowedAt = this.nowImpl() + this.config.statsMinIntervalMs;
    } finally {
      release();
    }
  }

  private async request(
    path: string,
    init: RequestInit,
    refreshed = false,
    rateLimited = false,
  ): Promise<unknown> {
    let attempt = 0;
    while (attempt < 3) {
      if (rateLimited) await this.waitForStatsSlot();

      const token = await this.oauth.accessToken(refreshed);
      const response = await this.fetchImpl(this.config.baseUrl + path, {
        ...init,
        headers: { authorization: "Bearer " + token, accept: "application/json", ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });

      if (response.status === 401 && !refreshed) {
        this.oauth.invalidate();
        return this.request(path, init, true, rateLimited);
      }

      if (response.ok) return response.json();

      const retryable = response.status === 429 || response.status === 500 || response.status === 502 ||
        response.status === 503 || response.status === 504;
      if (!retryable || attempt === 2) {
        throw new AvitoIntegrationError("Avito read failed with HTTP " + response.status, "HTTP", response.status);
      }

      const retryAfter = Number(response.headers.get("retry-after") ?? "");
      const retryAfterMs = Number.isFinite(retryAfter) && retryAfter >= 0 ? retryAfter * 1000 : 0;
      if (rateLimited && retryAfterMs > 0) {
        this.statsNextAllowedAt = Math.max(this.statsNextAllowedAt, this.nowImpl() + retryAfterMs);
      }

      const backoffMs = Number.isFinite(retryAfter) && retryAfter >= 0
        ? Math.min(retryAfterMs, 2000)
        : [200, 500][attempt] ?? 500;
      await this.sleepImpl(backoffMs);
      attempt += 1;
    }

    throw new AvitoIntegrationError("Avito read retry loop exhausted", "HTTP");
  }

  async readPage(page: number): Promise<InventoryPage> {
    const raw = await this.request("/core/v1/items?page=" + page + "&per_page=100", { method: "GET" }) as any;
    if (!raw || !Array.isArray(raw.resources) || !raw.meta) throw new AvitoIntegrationError("Invalid items response", "CONTRACT");
    const items = raw.resources.map((x: any) => {
      if (!Number.isSafeInteger(x?.id) || x.id <= 0) throw new AvitoIntegrationError("Invalid item id", "CONTRACT");
      return { externalItemId: String(x.id), status: typeof x.status === "string" ? x.status : undefined, raw: Object.freeze({ ...x }) };
    });
    if (!Number.isSafeInteger(raw.meta.pages) || raw.meta.pages < page) throw new AvitoIntegrationError("Invalid pagination metadata", "CONTRACT");
    return { items, page, isLastPage: page >= raw.meta.pages };
  }

  async itemStats(userId: number, itemIds: number[], dateFrom: string, dateTo: string): Promise<AvitoItemMetric[]> {
    if (!itemIds.length) return [];
    const requested = new Set(itemIds);
    const result: AvitoItemMetric[] = [];
    const seen = new Set<number>();
    const pageSize = 1000;

    for (let page = 0; page < 100; page += 1) {
      const offset = page * pageSize;
      const raw = await this.request("/stats/v2/accounts/" + userId + "/items", {
        method: "POST", headers: { "content-type": "application/json" },
        // The bundled official schema exposes categoryIDs/employeeIDs filters for itemAnalytics, not itemIDs.
        // Request item grouping and filter validated item-level rows locally.
        body: JSON.stringify({ dateFrom, dateTo, metrics:["impressions","views","contacts","allSpending","promoSpending","presenceSpending"], grouping:"item", limit:pageSize, offset }),
      }, false, true);
      const pageMetrics = normalizeItemStatsV2(raw);
      for (const metric of pageMetrics) {
        if (requested.has(metric.itemId) && !seen.has(metric.itemId)) {
          seen.add(metric.itemId);
          result.push(metric);
        }
      }
      if (pageMetrics.length < pageSize) break;
      if (page === 99) throw new AvitoIntegrationError("Stats v2 pagination exceeded safety limit", "CONTRACT");
    }

    return result;
  }

  async vasPrices(itemIds:number[]):Promise<AvitoVasPrices>{
    if(itemIds.length<1||itemIds.length>100||itemIds.some(id=>!Number.isSafeInteger(id)||id<=0)||new Set(itemIds).size!==itemIds.length){
      throw new AvitoIntegrationError("VAS itemIds must contain 1..100 unique positive safe integers","CONTRACT");
    }
    const identity=await this.request("/core/v1/accounts/self",{method:"GET"}) as any;
    if(!identity||!Number.isSafeInteger(identity.id)||identity.id<=0)throw new AvitoIntegrationError("Invalid Avito account identity for VAS price lookup","CONTRACT");
    const raw=await this.request("/core/v1/accounts/"+identity.id+"/vas/prices",{
      method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({itemIds}),
    });
    if(!Array.isArray(raw))throw new AvitoIntegrationError("Invalid VAS prices response: expected an array","CONTRACT");
    const requested=new Set(itemIds),seen=new Set<number>();
    const money=(value:unknown,field:string):number=>{
      if(!Number.isSafeInteger(value)||(value as number)<0)throw new AvitoIntegrationError("Invalid VAS "+field,"CONTRACT");
      return value as number;
    };
    const items=raw.map((entry:any):AvitoVasPriceItem=>{
      if(!Number.isSafeInteger(entry?.itemId)||entry.itemId<=0||!requested.has(entry.itemId)||seen.has(entry.itemId)){
        throw new AvitoIntegrationError("Invalid, duplicate or unrequested VAS itemId","CONTRACT");
      }
      seen.add(entry.itemId);
      if(!Array.isArray(entry.vas)||!Array.isArray(entry.stickers??[]))throw new AvitoIntegrationError("Invalid VAS services/stickers response","CONTRACT");
      const serviceSlugs=new Set<string>();
      const services=entry.vas.map((service:any):AvitoVasPrice=>{
        if(typeof service?.slug!=="string"||!service.slug.trim()||service.slug.length>100||serviceSlugs.has(service.slug))throw new AvitoIntegrationError("Invalid or duplicate VAS slug","CONTRACT");
        serviceSlugs.add(service.slug);
        return{slug:service.slug,priceRub:money(service.price,"price"),priceOldRub:service.priceOld===undefined||service.priceOld===null?null:money(service.priceOld,"priceOld")};
      });
      const stickers=(entry.stickers??[]).map((sticker:any):AvitoVasSticker=>{
        if(!Number.isSafeInteger(sticker?.id)||sticker.id<=0||typeof sticker.title!=="string"||typeof sticker.description!=="string")throw new AvitoIntegrationError("Invalid VAS sticker","CONTRACT");
        return{id:sticker.id,title:sticker.title.slice(0,200),description:sticker.description.slice(0,500)};
      });
      return{itemId:entry.itemId,services,stickers};
    });
    return{userId:identity.id,items};
  }

  async cpxBids(itemId: number): Promise<AvitoCpxBidInfo> {
    if (!Number.isSafeInteger(itemId) || itemId <= 0) {
      throw new AvitoIntegrationError("CPX itemId must be a positive safe integer", "CONTRACT");
    }
    const raw = await this.request("/cpxpromo/1/getBids/" + itemId, { method: "GET" }) as any;
    if (!raw || !Number.isSafeInteger(raw.actionTypeID) || raw.actionTypeID <= 0 ||
        typeof raw.selectedType !== "string" || !("manual" in raw) || !("auto" in raw)) {
      throw new AvitoIntegrationError("Invalid CPX bids response", "CONTRACT");
    }

    const money = (value: unknown, field: string, nullable = false): number | null => {
      if (value === null && nullable) return null;
      if (!Number.isSafeInteger(value) || (value as number) < 0) {
        throw new AvitoIntegrationError("Invalid CPX " + field, "CONTRACT");
      }
      return value as number;
    };
    const bid = (value: any): AvitoCpxBid => ({
      valuePenny: money(value?.valuePenny, "bid.valuePenny")!,
      minForecast: money(value?.minForecast, "bid.minForecast")!,
      maxForecast: money(value?.maxForecast, "bid.maxForecast")!,
      compare: money(value?.compare, "bid.compare")!,
    });
    const budget = (value: any): AvitoCpxBudgetValue => ({
      valuePenny: money(value?.valuePenny, "budget.valuePenny")!,
      minForecast: money(value?.minForecast, "budget.minForecast")!,
      maxForecast: money(value?.maxForecast, "budget.maxForecast")!,
      compare: money(value?.compare, "budget.compare")!,
    });

    let manual: AvitoCpxBidInfo["manual"] = null;
    if (raw.manual !== null) {
      if (!Array.isArray(raw.manual.bids) || raw.manual.bids.length < 1) {
        throw new AvitoIntegrationError("Invalid CPX manual bids", "CONTRACT");
      }
      manual = {
        bidPenny: money(raw.manual.bidPenny, "manual.bidPenny", true),
        limitPenny: money(raw.manual.limitPenny, "manual.limitPenny", true),
        minBidPenny: money(raw.manual.minBidPenny, "manual.minBidPenny")!,
        maxBidPenny: money(raw.manual.maxBidPenny, "manual.maxBidPenny")!,
        minLimitPenny: money(raw.manual.minLimitPenny, "manual.minLimitPenny")!,
        maxLimitPenny: money(raw.manual.maxLimitPenny, "manual.maxLimitPenny")!,
        recBidPenny: money(raw.manual.recBidPenny, "manual.recBidPenny")!,
        bids: raw.manual.bids.map(bid),
      };
    }

    let auto: AvitoCpxBidInfo["auto"] = null;
    if (raw.auto !== null) {
      if (typeof raw.auto !== "object") throw new AvitoIntegrationError("Invalid CPX auto response", "CONTRACT");
      auto = {
        budgetPenny: money(raw.auto.budgetPenny, "auto.budgetPenny", true),
        budgetType: raw.auto.budgetType === null ? null : String(raw.auto.budgetType),
        minBudgetPenny: money(raw.auto.minBudgetPenny, "auto.minBudgetPenny")!,
        maxBudgetPenny: money(raw.auto.maxBudgetPenny, "auto.maxBudgetPenny")!,
        dailyBudget: budget(raw.auto.dailyBudget),
        weeklyBudget: budget(raw.auto.weeklyBudget),
        monthlyBudget: budget(raw.auto.monthlyBudget),
      };
    }

    return { itemId, actionTypeId: raw.actionTypeID, selectedType: raw.selectedType, manual, auto, raw: Object.freeze({ ...raw }) };
  }

  async cpxPromotions(itemIDs: number[]): Promise<AvitoCpxPromotions> {
    if (itemIDs.length < 1 || itemIDs.length > 200 || itemIDs.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
      throw new AvitoIntegrationError("CPX itemIDs must contain 1..200 positive safe integers", "CONTRACT");
    }
    const raw = await this.request("/cpxpromo/1/getPromotionsByItemIds", {
      method:"POST", headers:{ "content-type":"application/json" }, body:JSON.stringify({ itemIDs }),
    }) as any;
    if (!raw || !Array.isArray(raw.items) || raw.items.length > 200) {
      throw new AvitoIntegrationError("Invalid CPX promotions response", "CONTRACT");
    }
    const requested = new Set(itemIDs);
    const seen = new Set<number>();
    const items = raw.items.map((item: any): AvitoCpxPromotionItem => {
      if (!Number.isSafeInteger(item?.itemID) || item.itemID <= 0 ||
          !Number.isSafeInteger(item?.actionTypeID) || item.actionTypeID <= 0) {
        throw new AvitoIntegrationError("Invalid CPX promotion item identity", "CONTRACT");
      }
      if (!requested.has(item.itemID)) throw new AvitoIntegrationError("CPX promotion response contains an unrequested item", "CONTRACT");
      if (seen.has(item.itemID)) throw new AvitoIntegrationError("CPX promotion response contains a duplicate item", "CONTRACT");
      seen.add(item.itemID);
      const parseManual = (value: any): AvitoCpxManualPromotion | null => value === null ? null : {
        bidPenny: moneyNullable(value?.bidPenny, "promotion.manual.bidPenny"),
        limitPenny: moneyNullable(value?.limitPenny, "promotion.manual.limitPenny"),
      };
      const parseAuto = (value: any): AvitoCpxAutoPromotion | null => value === null ? null : {
        budgetPenny: moneyNullable(value?.budgetPenny, "promotion.auto.budgetPenny"),
        budgetType: value?.budgetType === null ? null : String(value?.budgetType),
      };
      const moneyNullable = (value: unknown, field: string): number | null => {
        if (value === null) return null;
        if (!Number.isSafeInteger(value) || (value as number) < 0) throw new AvitoIntegrationError("Invalid CPX " + field, "CONTRACT");
        return value as number;
      };
      return { itemId:item.itemID, actionTypeId:item.actionTypeID, manualPromotion:parseManual(item.manualPromotion), autoPromotion:parseAuto(item.autoPromotion) };
    });
    return { items, raw: Object.freeze({ ...raw }) };
  }


  async autoloadCategoryTree(): Promise<AvitoAutoloadCategory[]> {
    const raw = await this.request("/autoload/v1/user-docs/tree", { method: "GET" });
    return parseAvitoAutoloadCategoryTree(raw);
  }

  async autoloadCategoryFields(nodeSlug: string): Promise<AvitoAutoloadCategoryFields> {
    const slug = nodeSlug.trim();
    if (!slug || slug.length > 200 || !/^[\p{L}\p{N}_-]+$/u.test(slug)) {
      throw new AvitoIntegrationError("Invalid Avito Autoload category slug", "CONTRACT");
    }
    const raw = await this.request(
      "/autoload/v1/user-docs/node/" + encodeURIComponent(slug) + "/fields",
      { method: "GET" },
    );
    return parseAvitoAutoloadCategoryFields(raw, slug);
  }

  async autoloadCategoryFieldsByPath(exactPath: readonly string[]): Promise<AvitoAutoloadCategoryFields> {
    const categories = await this.autoloadCategoryTree();
    const slug = resolveAvitoAutoloadCategorySlug(categories, exactPath);
    return this.autoloadCategoryFields(slug);
  }



  async autoloadUploads(input: AvitoAutoloadUploadsQuery = {}): Promise<AvitoAutoloadUploadsPage> {
    const perPage = autoloadPageSize(input.perPage, 10, 50, "perPage");
    const page = autoloadPage(input.page);
    const dateFrom = autoloadDateFilter(input.dateFrom, "dateFrom");
    const dateTo = autoloadDateFilter(input.dateTo, "dateTo");
    if (dateFrom && dateTo && Date.parse(dateFrom) > Date.parse(dateTo)) {
      throw new AvitoIntegrationError("Autoload dateFrom must not be later than dateTo", "CONTRACT");
    }
    const query = new URLSearchParams({ perPage: String(perPage), page: String(page) });
    if (dateFrom) query.set("dateFrom", dateFrom);
    if (dateTo) query.set("dateTo", dateTo);
    return parseAutoloadUploadsPage(await this.request("/autoload/v4/uploads?" + query.toString(), { method: "GET" }));
  }

  async autoloadCurrentUpload(): Promise<AvitoAutoloadUpload> {
    return parseAutoloadUpload(await this.request("/autoload/v4/uploads/current", { method: "GET" }));
  }

  async autoloadCurrentUploadItems(input: AvitoAutoloadItemsQuery = {}): Promise<AvitoAutoloadItemsPage> {
    return this.readAutoloadItemsPage("/autoload/v4/uploads/current/items", input);
  }

  async autoloadLastSuccessfulUpload(): Promise<AvitoAutoloadUpload> {
    return parseAutoloadUpload(await this.request("/autoload/v4/uploads/last_successful", { method: "GET" }));
  }

  async autoloadLastSuccessfulUploadItems(input: AvitoAutoloadItemsQuery = {}): Promise<AvitoAutoloadItemsPage> {
    return this.readAutoloadItemsPage("/autoload/v4/uploads/last_successful/items", input);
  }

  private async readAutoloadItemsPage(path: string, input: AvitoAutoloadItemsQuery): Promise<AvitoAutoloadItemsPage> {
    const perPage = autoloadPageSize(input.perPage, 20, 100, "perPage");
    const page = autoloadPage(input.page);
    const query = new URLSearchParams({ perPage: String(perPage), page: String(page) });
    if (input.query !== undefined) {
      if (!input.query.trim() || input.query.length > 10000) throw new AvitoIntegrationError("Autoload query filter is invalid", "CONTRACT");
      query.set("query", input.query);
    }
    if (input.sections !== undefined) {
      if (!input.sections.trim() || input.sections.length > 2000) throw new AvitoIntegrationError("Autoload sections filter is invalid", "CONTRACT");
      query.set("sections", input.sections);
    }
    return parseAutoloadItemsPage(await this.request(path + "?" + query.toString(), { method: "GET" }));
  }

}
