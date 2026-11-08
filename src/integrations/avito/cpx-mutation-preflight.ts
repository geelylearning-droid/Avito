import type { AvitoCpxBidInfo, AvitoCpxPromotions } from "./read-only-api.js";
import { preflightPromotionMutation, type PromotionMutationIntent, type PromotionMutationPreflight, type PromotionPreflightState } from "../../application/promotion/promotion-mutation-preflight.js";

export interface CpxPreflightReader {
  cpxBids(itemId:number):Promise<AvitoCpxBidInfo>;
  cpxPromotions(itemIds:number[]):Promise<AvitoCpxPromotions>;
}

export interface CpxMutationPreflightResult extends PromotionMutationPreflight {
  state?: PromotionPreflightState;
}

function parseItemId(value:string):number|undefined {
  if(!/^\d+$/.test(value)) return undefined;
  const n=Number(value);
  return Number.isSafeInteger(n)&&n>0?n:undefined;
}

export class AvitoCpxMutationPreflight {
  constructor(private readonly reader:CpxPreflightReader,private readonly now:()=>string=()=>new Date().toISOString()){}

  async check(intent:PromotionMutationIntent):Promise<CpxMutationPreflightResult>{
    const itemId=parseItemId(intent.itemId);
    if(!itemId) return {ready:false,blockers:["invalid_target_item_id"],warnings:[]};

    let bids:AvitoCpxBidInfo;
    let promotions:AvitoCpxPromotions;
    try{
      [bids,promotions]=await Promise.all([this.reader.cpxBids(itemId),this.reader.cpxPromotions([itemId])]);
    }catch{
      return {ready:false,blockers:["promotion_state_read_failed"],warnings:[]};
    }

    if(bids.itemId!==itemId) return {ready:false,blockers:["cpx_bid_item_id_mismatch"],warnings:[]};
    const promotion=promotions.items.find((row)=>row.itemId===itemId);
    // Missing rows are ambiguous: do not infer that promotion is absent.
    if(!promotion) return {ready:false,blockers:["promotion_state_row_missing"],warnings:[]};
    if(promotion.actionTypeId!==bids.actionTypeId ||
       (intent.targetActionTypeId!==undefined && promotion.actionTypeId!==intent.targetActionTypeId)) {
      return {ready:false,blockers:["cpx_action_type_mismatch"],warnings:[]};
    }
    if(promotion.manualPromotion!==null && promotion.autoPromotion!==null) {
      return {ready:false,blockers:["contradictory_promotion_strategies_active"],warnings:[]};
    }

    const currentMode:PromotionPreflightState["currentMode"] =
      promotion.manualPromotion ? "manual" :
      promotion.autoPromotion ? "auto" : "removed";
    const observedAt=this.now();
    const state:PromotionPreflightState={
      itemId:String(itemId),
      currentMode,
      actionTypeId:promotion.actionTypeId,
      currentBidKopecks:promotion.manualPromotion?.bidPenny ?? undefined,
      currentLimitKopecks:promotion.manualPromotion?.limitPenny ?? undefined,
      currentBudgetKopecks:promotion.autoPromotion?.budgetPenny ?? undefined,
      currentBudgetType:promotion.autoPromotion?.budgetType ?? undefined,
      minBidKopecks:bids.manual?.minBidPenny,
      maxBidKopecks:bids.manual?.maxBidPenny,
      minLimitKopecks:bids.manual?.minLimitPenny,
      maxLimitKopecks:bids.manual?.maxLimitPenny,
      minBudgetKopecks:bids.auto?.minBudgetPenny,
      maxBudgetKopecks:bids.auto?.maxBudgetPenny,
      observedAt,
    };

    const result=preflightPromotionMutation(state,intent,observedAt);
    if(intent.targetMode==="manual" && bids.manual===null) result.blockers.push("manual_promotion_not_available");
    if(intent.targetMode==="auto" && bids.auto===null) result.blockers.push("auto_promotion_not_available");
    result.ready=result.blockers.length===0;
    return {...result,state};
  }
}
