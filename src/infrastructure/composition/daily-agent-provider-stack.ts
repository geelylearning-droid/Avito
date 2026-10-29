import type { DailyAgentDataProvider } from "../../application/agent/daily-agent-data-provider.js";
import { EvidenceHydratedDailyAgentDataProvider } from "../../application/agent/evidence-hydrated-daily-provider.js";
import { MediaHydratedDailyAgentDataProvider } from "../../application/agent/media-hydrated-daily-provider.js";
import type { AgentEvidenceProvider } from "../../application/agent/agent-evidence-provider.js";
import type { ListingMediaStore } from "../db/postgres-listing-media-store.js";

export function buildDailyAgentProvider(input: {
  portfolio: DailyAgentDataProvider;
  evidence: AgentEvidenceProvider;
  media: ListingMediaStore;
}): DailyAgentDataProvider {
  const withEvidence = new EvidenceHydratedDailyAgentDataProvider(input.portfolio, input.evidence);
  return new MediaHydratedDailyAgentDataProvider(withEvidence, input.media);
}
