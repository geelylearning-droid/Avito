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

  /**
   * Fetches an Avito JSON value catalog through the existing OAuth client.
   * The URL is treated as untrusted schema data: only the configured Avito
   * origin and the documented user-docs catalog route are accepted.
   * The response is bounded and returned as unknown until its payload
   * contract is confirmed by a real Avito response.
   */
  async autoloadJsonCatalog(catalogUrl: string): Promise<unknown> {
    let url: URL;
    let base: URL;
    try {
      url = new URL(catalogUrl);
      base = new URL(this.config.baseUrl);
    } catch {
      throw new AvitoIntegrationError("Invalid Avito Autoload JSON catalog URL", "CONTRACT");
    }
    const pathMatch = /^\/autoload\/v1\/user-docs\/node\/([^/]+)\/field\/([A-Za-z0-9_-]+)\/values-json$/.exec(url.pathname);
    if (url.protocol !== "https:" || base.protocol !== "https:" || url.origin !== base.origin ||
        url.username || url.password || url.search || url.hash || !pathMatch) {
      throw new AvitoIntegrationError("Avito Autoload JSON catalog URL is outside the allowed endpoint", "CONTRACT");
    }
    try {
      const encodedCategorySlug = pathMatch[1];
      if (typeof encodedCategorySlug !== "string") throw new Error("missing category slug");
      const categorySlug = decodeURIComponent(encodedCategorySlug);
      if (!categorySlug || categorySlug.length > 200 || categorySlug.includes("/") || categorySlug.includes("\\")) {
        throw new Error("invalid category slug");
      }
    } catch {
      throw new AvitoIntegrationError("Invalid Avito Autoload JSON catalog category path", "CONTRACT");
    }

    const maxBytes = 1_048_576;
    for (let authAttempt = 0; authAttempt < 2; authAttempt += 1) {
      const token = await this.oauth.accessToken(authAttempt === 1);
      let response: Response;
      try {
        response = await this.fetchImpl(url.toString(), {
          method: "GET",
          headers: { authorization: "Bearer " + token, accept: "application/json" },
          signal: AbortSignal.timeout(this.config.timeoutMs),
          redirect: "error",
          cache: "no-store",
        });
      } catch {
        throw new AvitoIntegrationError("Avito Autoload catalog request failed", "HTTP");
      }
      if (response.status === 401 && authAttempt === 0) {
        this.oauth.invalidate();
        continue;
      }
      if (!response.ok) {
        throw new AvitoIntegrationError("Avito Autoload catalog read failed with HTTP " + response.status, "HTTP", response.status);
      }
      const contentType = response.headers.get("content-type") ?? "";
      if (!/^application\/(?:[a-z0-9.+-]+\+)?json(?:\s*;|$)/i.test(contentType)) {
        throw new AvitoIntegrationError("Avito Autoload catalog response is not JSON", "CONTRACT");
      }
      const declaredLength = Number(response.headers.get("content-length") ?? "");
      if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
        throw new AvitoIntegrationError("Avito Autoload catalog response exceeds the 1 MiB limit", "CONTRACT");
      }
      if (!response.body) throw new AvitoIntegrationError("Avito Autoload catalog response has no body", "CONTRACT");
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          total += part.value.byteLength;
          if (total > maxBytes) {
            await reader.cancel();
            throw new AvitoIntegrationError("Avito Autoload catalog response exceeds the 1 MiB limit", "CONTRACT");
          }
          chunks.push(part.value);
        }
      } finally {
        reader.releaseLock();
      }
      const bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      try {
        return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
      } catch {
        throw new AvitoIntegrationError("Avito Autoload catalog returned invalid JSON", "CONTRACT");
      }
    }
    throw new AvitoIntegrationError("Avito Autoload catalog authorization retry exhausted", "AUTH");
  }

  async autoloadCategoryFieldsByPath(exactPath: readonly string[]): Promise<AvitoAutoloadCategoryFields> {
    const categories = await this.autoloadCategoryTree();
    const slug = resolveAvitoAutoloadCategorySlug(categories, exactPath);
    return this.autoloadCategoryFields(slug);
  }


}
