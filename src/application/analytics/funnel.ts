import type { LeadEvent, PlatformMetricWindow, UUID } from "../../domain/model.js";

export interface FunnelSnapshot {
  listingId: UUID;
  impressions?: number;
  views?: number;
  contacts?: number;
  qualifiedLeads?: number;
  viewings?: number;
  reservations?: number;
  deals?: number;
  /** Distinct CRM people with a DEAL stage; may differ from financial deal records. */
  crmDealStageCount?: number;
  /** Exact CONTACT-event cohort progression; legacy unlinked stage events are counted separately. */
  contactCohort?: {
    contacts: number;
    qualified: number;
    viewings: number;
    reservations: number;
    deals: number;
    lost: number;
    unlinkedContactEvents: number;
    unlinkedStageEvents: number;
    invalidLinkedStageEvents: number;
    linkIntegrityComplete: boolean;
  };
  spendKopecks?: number;
}

type MetricKey = keyof Pick<PlatformMetricWindow,"impressions"|"views"|"contacts"|"qualifiedLeads"|"spendKopecks">;

function sumKnown(values: Array<number | undefined>): number | undefined {
  const known = values.filter((value): value is number => value !== undefined);
  return known.length === 0 ? undefined : known.reduce((sum, value) => sum + value, 0);
}

function assertNonOverlappingWindows(windows: readonly PlatformMetricWindow[]): void {
  // Different systems can legitimately report the same time window. Validate
  // overlap only within one source; cross-source rows are not additive evidence.
  const bySource = new Map<string, PlatformMetricWindow[]>();
  for (const window of windows) {
    const sourceWindows = bySource.get(window.source) ?? [];
    sourceWindows.push(window);
    bySource.set(window.source, sourceWindows);
  }

  for (const [source, sourceWindows] of bySource) {
    const sorted = sourceWindows.map((row) => {
      const fromMs = Date.parse(row.from);
      const toMs = Date.parse(row.to);
      if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || fromMs >= toMs) {
        throw new Error(`Invalid metric window for listing ${row.listingId} from source ${source}: ${row.from}..${row.to}`);
      }
      return { row, fromMs, toMs };
    }).sort((a, b) => a.fromMs - b.fromMs || a.toMs - b.toMs);
    for (let i = 1; i < sorted.length; i += 1) {
      const previous = sorted[i - 1]!;
      const current = sorted[i]!;
      if (current.fromMs < previous.toMs) {
        throw new Error(
          `Overlapping metric windows for listing ${current.row.listingId} from source ${source}: ${previous.row.from}..${previous.row.to} overlaps ${current.row.from}..${current.row.to}`,
        );
      }
    }
  }
}

function sumFromSources(
  windows: readonly PlatformMetricWindow[],
  metric: MetricKey,
  sourcePriority: readonly PlatformMetricWindow["source"][],
): number | undefined {
  for (const source of sourcePriority) {
    const total = sumKnown(windows.filter((window) => window.source === source).map((window) => window[metric]));
    if (total !== undefined) return total;
  }
  return undefined;
}

export function buildFunnel(
  listingId: UUID,
  windows: readonly PlatformMetricWindow[],
  leads: readonly LeadEvent[],
  activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>,
): FunnelSnapshot {
  const relevant = windows.filter((window) => window.listingId === listingId);
  assertNonOverlappingWindows(relevant);

  const scopedContacts = leads.filter((event) => event.source === "crm" && event.stage === "CONTACT"
    && (event.listingId === listingId
      || (event.listingId === undefined && event.propertyId !== undefined
        && (activeListingIdsByProperty?.get(event.propertyId) ?? []).length === 1
        && activeListingIdsByProperty?.get(event.propertyId)?.[0] === listingId)));
  const scopedContactIds = new Set(scopedContacts.flatMap((event) => event.sourceRecordId ? [event.sourceRecordId] : []));
  const allContactsBySourceId = new Map(leads.flatMap((event) =>
    event.source === "crm" && event.stage === "CONTACT" && event.sourceRecordId
      ? [[event.sourceRecordId, event] as const] : []));
  const listingLeads = leads.filter((event) => {
    if (event.listingId !== undefined) return event.listingId === listingId;
    if (event.source === "crm" && event.stage !== "CONTACT"
      && event.originatingContactSourceRecordId && scopedContactIds.has(event.originatingContactSourceRecordId)) return true;
    if (event.propertyId !== undefined) {
      const candidates = activeListingIdsByProperty?.get(event.propertyId) ?? [];
      if (candidates.length === 1) return candidates[0] === listingId;
      return event.source === "crm" && event.stage === "CONTACT"
        && (candidates.length === 0 || candidates.includes(listingId));
    }
    if (event.source === "crm" && event.stage === "CONTACT") return true;
    // An unscoped, unlinked CRM stage event may belong to any listing.
    // A link to a known CONTACT belonging elsewhere is not a blocker here.
    if (event.source !== "crm" || event.stage === "CONTACT") return false;
    if (!event.originatingContactSourceRecordId) return true;
    const origin = allContactsBySourceId.get(event.originatingContactSourceRecordId);
    if (!origin) return true;
    if (origin.listingId !== undefined) return origin.listingId === listingId;
    if (origin.propertyId !== undefined) {
      const candidates = activeListingIdsByProperty?.get(origin.propertyId) ?? [];
      return candidates.length === 0 || candidates.includes(listingId);
    }
    return true;
  });
  const contactEvents = listingLeads.filter((event) =>
    event.source === "crm" && event.stage === "CONTACT");
  const contactsBySourceId = new Map(contactEvents.flatMap((event) =>
    event.sourceRecordId ? [[event.sourceRecordId, event] as const] : []));
  const pipelineEvents = listingLeads.filter((event) => event.source === "crm" && event.stage !== "CONTACT");
  const unlinkedContactEvents = contactEvents.filter((event) => !event.sourceRecordId || !event.listingId).length;
  const unlinkedStageEvents = pipelineEvents.filter((event) => !event.originatingContactSourceRecordId).length;
  const linkedStageEvents = pipelineEvents.filter((event) => Boolean(event.originatingContactSourceRecordId));
  const validCohortStageEvents = linkedStageEvents.filter((event) => {
    const contact = contactsBySourceId.get(event.originatingContactSourceRecordId!);
    return Boolean(contact && event.personKey === contact.personKey
      && Date.parse(event.occurredAt) >= Date.parse(contact!.occurredAt)
      && (!event.listingId || event.listingId === listingId)
      && (!event.propertyId || !contact!.propertyId || event.propertyId === contact!.propertyId));
  });
  const invalidLinkedStageEvents = linkedStageEvents.length - validCohortStageEvents.length;
  const cohortCount = (stage: LeadEvent["stage"]) => new Set(validCohortStageEvents
    .filter((event) => event.stage === stage).map((event) => event.originatingContactSourceRecordId)).size;
  const contactCohortAttributionComplete = contactEvents.length > 0
    && unlinkedContactEvents === 0
    && contactsBySourceId.size === contactEvents.length
    && unlinkedStageEvents === 0
    && invalidLinkedStageEvents === 0;
  const stageCountsAvailable = unlinkedContactEvents === 0 && unlinkedStageEvents === 0 && invalidLinkedStageEvents === 0;
  const stageCount = (stage: LeadEvent["stage"]): number | undefined => {
    const matching = listingLeads.filter((event) => event.stage === stage);
    if (matching.length === 0) return undefined;
    return new Set(matching.map((event) => event.personKey)).size;
  };

  return {
    listingId,
    // Avito owns platform traffic and spend metrics. Never add them to CRM or
    // derived copies of the same observation.
    impressions: sumFromSources(relevant, "impressions", ["avito"]),
    views: sumFromSources(relevant, "views", ["avito"]),
    contacts: sumFromSources(relevant, "contacts", ["avito"]),
    // Raw stage counts remain descriptive; exact CONTACT-cohort counts are
    // exposed separately and are not treated as complete without a watermark.
    qualifiedLeads: (unlinkedContactEvents > 0 || unlinkedStageEvents > 0 || invalidLinkedStageEvents > 0)
      ? undefined
      : stageCount("QUALIFIED") ?? sumFromSources(relevant, "qualifiedLeads", ["crm", "derived", "avito"]),
    viewings: stageCountsAvailable ? stageCount("VIEWING") : undefined,
    reservations: stageCountsAvailable ? stageCount("RESERVATION") : undefined,
    deals: stageCountsAvailable ? stageCount("DEAL") : undefined,
    crmDealStageCount: stageCountsAvailable ? stageCount("DEAL") : undefined,
    ...(contactEvents.length ? { contactCohort: {
      contacts: contactsBySourceId.size,
      qualified: cohortCount("QUALIFIED"),
      viewings: cohortCount("VIEWING"),
      reservations: cohortCount("RESERVATION"),
      deals: cohortCount("DEAL"),
      lost: cohortCount("LOST"),
      unlinkedContactEvents,
      unlinkedStageEvents,
      invalidLinkedStageEvents,
      linkIntegrityComplete: contactCohortAttributionComplete,
    } } : {}),
    spendKopecks: sumFromSources(relevant, "spendKopecks", ["avito"]),

  };
}
