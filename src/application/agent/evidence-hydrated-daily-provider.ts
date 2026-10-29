import type { DailyAgentDataProvider, DailyAgentDataset } from "./daily-agent-data-provider.js";
import type { AgentEvidenceProvider } from "./agent-evidence-provider.js";

export class EvidenceHydratedDailyAgentDataProvider implements DailyAgentDataProvider {
  constructor(
    private readonly base: DailyAgentDataProvider,
    private readonly evidence: AgentEvidenceProvider,
  ) {}

  async loadDataset(input: { from: string; to: string; capturedAt: string }): Promise<DailyAgentDataset> {
    const dataset = await this.base.loadDataset(input);
    const leads = dataset.leads.length
      ? dataset.leads
      : await this.evidence.loadLeads(dataset.items.map((x) => x.listing.id), input.from, input.to);
    const items = await Promise.all(dataset.items.map(async (item) => ({
      ...item,
      facts: await this.evidence.loadFacts(item.listing.propertyId),
    })));
    return { ...dataset, items, leads };
  }
}
