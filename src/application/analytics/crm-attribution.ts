import type { LeadEvent, UUID } from "../../domain/model.js";

export type AttributionStatus = "DIRECT" | "PROPERTY_SINGLETON" | "AMBIGUOUS" | "UNATTRIBUTED";

export interface OutcomeAttribution {
  eventId: UUID;
  listingId?: UUID;
  status: AttributionStatus;
  confidence: number;
  evidence: string[];
}

export function attributeCrmOutcome(input:{
  event: LeadEvent;
  activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>;
}): OutcomeAttribution {
  const { event } = input;
  if (event.listingId) {
    return {eventId:event.id,listingId:event.listingId,status:"DIRECT",confidence:1,evidence:["crm_listing_id"]};
  }
  if (!event.propertyId) {
    return {eventId:event.id,status:"UNATTRIBUTED",confidence:0,evidence:["missing_listing_and_property"]};
  }
  const candidates=input.activeListingIdsByProperty?.get(event.propertyId) ?? [];
  if (candidates.length===1) {
    return {eventId:event.id,listingId:candidates[0],status:"PROPERTY_SINGLETON",confidence:0.8,evidence:["crm_property_id","single_active_listing"]};
  }
  if (candidates.length>1) {
    return {eventId:event.id,status:"AMBIGUOUS",confidence:0,evidence:["crm_property_id","multiple_active_listings"]};
  }
  return {eventId:event.id,status:"UNATTRIBUTED",confidence:0,evidence:["crm_property_id","no_active_listing"]};
}

export function attributeCrmOutcomes(input:{
  events: readonly LeadEvent[];
  activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>;
}): OutcomeAttribution[] {
  return input.events.map(event=>attributeCrmOutcome({event,activeListingIdsByProperty:input.activeListingIdsByProperty}));
}
