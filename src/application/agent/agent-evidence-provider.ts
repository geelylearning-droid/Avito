import type { LeadEvent } from "../../domain/model.js";
import type { VerifiedPropertyFact } from "../content/content-engine.js";

export interface AgentEvidenceProvider {
  loadLeads(listingIds: readonly string[], from: string, to: string): Promise<readonly LeadEvent[]>;
  loadFacts(propertyId: string): Promise<readonly VerifiedPropertyFact[]>;
}
