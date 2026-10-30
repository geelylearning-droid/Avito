import type { DealFinancialOutcome, LeadEvent, UUID } from "../../domain/model.js";

export type AttributionStatus = "DIRECT" | "PROPERTY_SINGLETON" | "AMBIGUOUS" | "UNATTRIBUTED";

export interface OutcomeAttribution {
  eventId: UUID;
  listingId?: UUID;
  status: AttributionStatus;
  confidence: number;
  evidence: string[];
}

interface AttributionSubject { id: UUID; propertyId?: UUID; listingId?: UUID; }

function attributeSubject(subject: AttributionSubject, activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>): OutcomeAttribution {
  const event = subject;
  if (event.listingId) {
    return {eventId:event.id,listingId:event.listingId,status:"DIRECT",confidence:1,evidence:["crm_listing_id"]};
  }
  if (!event.propertyId) {
    return {eventId:event.id,status:"UNATTRIBUTED",confidence:0,evidence:["missing_listing_and_property"]};
  }
  const candidates=activeListingIdsByProperty?.get(event.propertyId) ?? [];
  if (candidates.length===1) {
    return {eventId:event.id,listingId:candidates[0],status:"PROPERTY_SINGLETON",confidence:0.8,evidence:["crm_property_id","single_active_listing"]};
  }
  if (candidates.length>1) {
    return {eventId:event.id,status:"AMBIGUOUS",confidence:0,evidence:["crm_property_id","multiple_active_listings"]};
  }
  return {eventId:event.id,status:"UNATTRIBUTED",confidence:0,evidence:["crm_property_id","no_active_listing"]};
}

export function attributeCrmOutcome(input:{
  event: LeadEvent;
  activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>;
}): OutcomeAttribution {
  return attributeSubject(input.event, input.activeListingIdsByProperty);
}

export function attributeDealFinancialOutcome(input:{
  outcome: DealFinancialOutcome;
  activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>;
}): OutcomeAttribution {
  return attributeSubject(input.outcome, input.activeListingIdsByProperty);
}

export function attributeCrmOutcomes(input:{
  events: readonly LeadEvent[];
  activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>;
}): OutcomeAttribution[] {
  return input.events.map(event=>attributeCrmOutcome({event,activeListingIdsByProperty:input.activeListingIdsByProperty}));
}

export interface AttributionCoverage {
  total: number;
  attributed: number;
  direct: number;
  inferred: number;
  ambiguous: number;
  unattributed: number;
  attributedRate: number;
  directRate: number;
}

export function summarizeAttributionCoverage(attributions: readonly OutcomeAttribution[]): AttributionCoverage {
  const total=attributions.length;
  const direct=attributions.filter(x=>x.status==="DIRECT").length;
  const inferred=attributions.filter(x=>x.status==="PROPERTY_SINGLETON").length;
  const ambiguous=attributions.filter(x=>x.status==="AMBIGUOUS").length;
  const unattributed=attributions.filter(x=>x.status==="UNATTRIBUTED").length;
  const attributed=direct+inferred;
  return {
    total,attributed,direct,inferred,ambiguous,unattributed,
    attributedRate:total===0?0:attributed/total,
    directRate:total===0?0:direct/total,
  };
}
