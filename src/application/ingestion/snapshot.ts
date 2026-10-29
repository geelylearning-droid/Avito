import type {
  ISODateTime,
  PlatformMetricWindow,
  UUID,
} from "../../domain/model.js";
import type { AvitoItemMetric } from "../../integrations/avito/stats.js";

export function toMetricWindow(
  id: UUID,
  listingId: UUID,
  metric: AvitoItemMetric,
  from: ISODateTime,
  to: ISODateTime,
  capturedAt: ISODateTime,
): PlatformMetricWindow {
  return {
    id,
    listingId,
    externalItemId: String(metric.itemId),
    from,
    to,
    ...(metric.impressions === undefined
      ? {}
      : { impressions: metric.impressions }),
    ...(metric.views === undefined ? {} : { views: metric.views }),
    ...(metric.contacts === undefined ? {} : { contacts: metric.contacts }),
    ...(metric.allSpendingKopecks === undefined
      ? {}
      : { spendKopecks: metric.allSpendingKopecks }),
    source: "avito",
    capturedAt,
  };
}
