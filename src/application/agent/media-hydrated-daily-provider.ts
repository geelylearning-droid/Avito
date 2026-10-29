import type { DailyAgentDataProvider, DailyAgentDataset } from "./daily-agent-data-provider.js";
import type { ListingMediaStore } from "../../infrastructure/db/postgres-listing-media-store.js";

export class MediaHydratedDailyAgentDataProvider implements DailyAgentDataProvider {
  constructor(private readonly base: DailyAgentDataProvider, private readonly mediaStore: ListingMediaStore) {}

  async loadDataset(input: { from: string; to: string; capturedAt: string }): Promise<DailyAgentDataset> {
    const dataset = await this.base.loadDataset(input);
    const media = await this.mediaStore.loadForListings(dataset.items.map((x) => x.listing.id));
    return {
      ...dataset,
      items: dataset.items.map((item) => ({
        ...item,
        ...(media.get(item.listing.id)?.length ? { media:media.get(item.listing.id)! } : {}),
      })),
    };
  }
}
