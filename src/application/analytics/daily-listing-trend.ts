import type { DealFinancialOutcome, LeadEvent, PlatformMetricWindow, UUID } from "../../domain/model.js";
import { buildEconomicSnapshot } from "./economic-snapshot.js";
import { LEAD_TO_DEAL_MATURATION_DAYS } from "../../domain/financial-policy.js";

const DAY_MS = 86_400_000;

export interface DailyListingObservation {
  listingId: string;
  day: string;
  metricWindowId: string;
  statsCapturedAt: string;
  spendKopecks?: number;
  views?: number;
  contacts?: number;
  crmContacts?: number;
  qualifiedLeads?: number;
  viewings?: number;
  reservations?: number;
  deals?: number;
  lost?: number;
  qualifiedLeadCoverage: "COMPLETE" | "INCOMPLETE";
  marginKopecks?: number;
  financialEvidence: "MATURED" | "IMMATURE" | "INCOMPLETE";
  cohortMaturesAt: string;
}

export interface ListingTrendSignal {
  listingId: string;
  metric: "CPQL" | "QUALIFIED_LEAD_COUNT" | "CONTACT_TO_QUALIFIED_RATE" | "CONTACT_TO_VIEWING_RATE"
    | "CONTACT_TO_RESERVATION_RATE" | "CONTACT_TO_DEAL_RATE" | "CONTACT_TO_LOST_EVENT_RATE"
    | "VIEW_TO_CONTACT_RATE" | "NET_CONTRIBUTION_PER_SPEND";
  direction: "WORSENING" | "IMPROVING" | "STABLE";
  previousValue: number;
  recentValue: number;
  relativeChange: number;
  previousPeriod: { from: string; to: string; observations: number; qualifiedLeads?: number };
  recentPeriod: { from: string; to: string; observations: number; qualifiedLeads?: number };
  evidence: "OBSERVATIONAL" | "MATURED_FINANCIAL_COHORT";
}

export interface DailyListingTrendReport {
  generatedAt: string;
  status: "SIGNALS_AVAILABLE" | "INSUFFICIENT_DATA";
  observationUnit: "LISTING_UTC_DAY";
  cohortMaturationDays: number;
  observations: DailyListingObservation[];
  signals: ListingTrendSignal[];
  coverage: {
    exactDailyWindows: number;
    missingSpendWindows: number;
    qualifiedLeadCompleteListingDays: number;
    maturedFinancialDays: number;
    listingsWithSignals: number;
  };
  limitations: string[];
}

function utcDayStart(value: string): number {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new Error("Invalid daily trend timestamp");
  const date = new Date(parsed);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function safeNonNegative(value: number | undefined, label: string): void {
  if (value !== undefined && (!Number.isSafeInteger(value) || value < 0)) {
    throw new Error("Invalid daily trend " + label);
  }
}

function propertyCouldBelongToListing(
  propertyId: string | undefined,
  listingId: string,
  activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>,
  propertyIdByListing?: ReadonlyMap<UUID, UUID>,
): boolean {
  if (!propertyId) return false;
  return propertyIdByListing?.get(listingId) === propertyId
    || (activeListingIdsByProperty?.get(propertyId) ?? []).includes(listingId);
}

function periodSummary(rows: readonly DailyListingObservation[], from: number, to: number) {
  return rows.filter((row) => Date.parse(row.day) >= from && Date.parse(row.day) < to);
}

function compareRate(
  listingId: string,
  metric: ListingTrendSignal["metric"],
  previous: number,
  recent: number,
  previousPeriod: ListingTrendSignal["previousPeriod"],
  recentPeriod: ListingTrendSignal["recentPeriod"],
  evidence: ListingTrendSignal["evidence"],
  worseningWhenHigher: boolean,
  threshold: number,
): ListingTrendSignal {
  const relativeChange = previous === 0 ? (recent === 0 ? 0 : (recent > 0 ? 1 : -1))
    : (recent - previous) / Math.abs(previous);
  const worsening = worseningWhenHigher ? relativeChange >= threshold : relativeChange <= -threshold;
  const improving = worseningWhenHigher ? relativeChange <= -threshold : relativeChange >= threshold;
  return {
    listingId, metric,
    direction: worsening ? "WORSENING" : improving ? "IMPROVING" : "STABLE",
    previousValue: previous, recentValue: recent, relativeChange,
    previousPeriod, recentPeriod, evidence,
  };
}

/**
 * Builds listing-level trends from exact, non-overlapping UTC-day Avito windows.
 * Portfolio-level trends are deliberately omitted because this dataset does not
 * contain historical inventory ownership snapshots.
 */
export function buildDailyListingTrend(input: {
  generatedAt: string;
  listingIds: readonly UUID[];
  windows: readonly PlatformMetricWindow[];
  leads: readonly LeadEvent[];
  dealFinancialOutcomes: readonly DealFinancialOutcome[];
  activeListingIdsByProperty?: ReadonlyMap<UUID, readonly UUID[]>;
  propertyIdByListing?: ReadonlyMap<UUID, UUID>;
  crmFinancialsCompleteThrough?: string;
  crmLeadsCompleteThrough?: string;
  lookbackDays?: number;
  minimumQualifiedLeadsPerPeriod?: number;
  minimumContactsPerPeriod?: number;
  minimumViewsPerPeriod?: number;
  relativeChangeThreshold?: number;
}): DailyListingTrendReport {
  const nowMs = Date.parse(input.generatedAt);
  if (!Number.isFinite(nowMs)) throw new Error("Invalid daily trend generatedAt");
  for (const window of input.windows) {
    if (window.source !== "avito") continue;
    safeNonNegative(window.spendKopecks, "spend");
    safeNonNegative(window.views, "views");
    safeNonNegative(window.contacts, "contacts");
  }
  const lookbackDays = input.lookbackDays ?? LEAD_TO_DEAL_MATURATION_DAYS + 15;
  const minimumQualified = input.minimumQualifiedLeadsPerPeriod ?? 3;
  const minimumContacts = input.minimumContactsPerPeriod ?? 10;
  const minimumViews = input.minimumViewsPerPeriod ?? 100;
  const threshold = input.relativeChangeThreshold ?? 0.2;
  if (!Number.isSafeInteger(lookbackDays) || lookbackDays < 14 || lookbackDays > 400) throw new Error("Invalid daily trend lookback");
  if (!Number.isSafeInteger(minimumQualified) || minimumQualified < 1) throw new Error("Invalid daily trend qualified-lead minimum");
  if (!Number.isSafeInteger(minimumContacts) || minimumContacts < 1) throw new Error("Invalid daily trend contact minimum");
  if (!Number.isSafeInteger(minimumViews) || minimumViews < 1) throw new Error("Invalid daily trend view minimum");
  if (!Number.isFinite(threshold) || threshold <= 0 || threshold >= 1) throw new Error("Invalid daily trend threshold");
  const listingIds = [...new Set(input.listingIds)];
  if (listingIds.length !== input.listingIds.length || listingIds.some((id) => !id.trim())) throw new Error("Invalid daily trend listing scope");

  const todayStart = utcDayStart(input.generatedAt);
  const firstDay = todayStart - lookbackDays * DAY_MS;
  const listingSet = new Set(listingIds);
  const dailyRows = input.windows.filter((row) => row.source === "avito" && listingSet.has(row.listingId));
  const byListingDay = new Map<string, PlatformMetricWindow[]>();
  for (const row of dailyRows) {
    const from = Date.parse(row.from), to = Date.parse(row.to);
    if (!Number.isFinite(from) || !Number.isFinite(to) || from >= to) throw new Error("Invalid Avito daily metric window");
    if (from < firstDay || to > todayStart) continue;
    const key = row.listingId + "|" + from;
    const group = byListingDay.get(key) ?? [];
    group.push(row);
    byListingDay.set(key, group);
  }

  const observations: DailyListingObservation[] = [];
  let exactDailyWindows = 0;
  let missingSpendWindows = 0;
  let qualifiedLeadCompleteListingDays = 0;
  let maturedFinancialDays = 0;
  const leadWatermark = input.crmLeadsCompleteThrough ? Date.parse(input.crmLeadsCompleteThrough) : Number.NaN;
  const financialWatermark = input.crmFinancialsCompleteThrough ? Date.parse(input.crmFinancialsCompleteThrough) : Number.NaN;

  for (let dayStart = firstDay; dayStart < todayStart; dayStart += DAY_MS) {
    const dayEnd = dayStart + DAY_MS;
    const dayWindows: PlatformMetricWindow[] = [];
    for (const listingId of listingIds) {
      const rows = byListingDay.get(listingId + "|" + dayStart) ?? [];
      if (rows.length !== 1) continue;
      const row = rows[0]!;
      if (Date.parse(row.from) !== dayStart || Date.parse(row.to) !== dayEnd) continue;
      exactDailyWindows += 1;
      safeNonNegative(row.spendKopecks, "spend");
      safeNonNegative(row.views, "views");
      safeNonNegative(row.contacts, "contacts");
      if (row.spendKopecks === undefined) missingSpendWindows += 1;
      dayWindows.push(row);
    }
    if (!dayWindows.length) continue;
    const snapshot = buildEconomicSnapshot({
      listingIds: dayWindows.map((row) => row.listingId),
      windows: dayWindows,
      leads: input.leads,
      dealFinancialOutcomes: input.dealFinancialOutcomes,
      activeListingIdsByProperty: input.activeListingIdsByProperty,
      crmFinancialsCompleteThrough: input.crmFinancialsCompleteThrough,
      crmLeadsCompleteThrough: input.crmLeadsCompleteThrough,
      now: input.generatedAt,
    });
    for (const row of dayWindows) {
      const listingSnapshot = snapshot.listings.get(row.listingId);
      // Attribute pipeline progression to the original CONTACT cohort, not the
      // date when a mutable CRM status happened to change.
      const maturityAt = dayEnd + LEAD_TO_DEAL_MATURATION_DAYS * DAY_MS;
      const cohortContacts = input.leads.filter((lead) => lead.stage === "CONTACT" && lead.source === "crm"
        && Date.parse(lead.occurredAt) >= dayStart && Date.parse(lead.occurredAt) < dayEnd
        && lead.listingId === row.listingId);
      const mappedPropertyIds = [...(input.activeListingIdsByProperty?.entries() ?? [])]
        .filter(([, ids]) => ids.includes(row.listingId)).map(([propertyId]) => propertyId);
      const knownPropertyId = input.propertyIdByListing?.get(row.listingId)
        ?? (mappedPropertyIds.length === 1 ? mappedPropertyIds[0] : undefined);
      const invalidCohortContactIdentity = cohortContacts.some((contact) =>
        contact.propertyId !== undefined && knownPropertyId !== undefined && contact.propertyId !== knownPropertyId);
      const cohortContactIds = new Set(cohortContacts.flatMap((lead) => lead.sourceRecordId ? [lead.sourceRecordId] : []));
      const cohortStartAt = cohortContacts.reduce((earliest, contact) =>
        Math.min(earliest, Date.parse(contact.occurredAt)), Number.POSITIVE_INFINITY);
      const linkedPipelineEvents = input.leads.filter((lead) => lead.stage !== "CONTACT" && lead.source === "crm"
        && lead.originatingContactSourceRecordId !== undefined
        && cohortContactIds.has(lead.originatingContactSourceRecordId)
        && Date.parse(lead.occurredAt) <= maturityAt);
      const contactBySourceId = new Map(cohortContacts.flatMap((lead) =>
        lead.sourceRecordId ? [[lead.sourceRecordId, lead] as const] : []));
      const invalidLinkedPipelineEvent = linkedPipelineEvents.some((event) => {
        const contact = contactBySourceId.get(event.originatingContactSourceRecordId!);
        return !contact || event.personKey !== contact.personKey
          || Date.parse(event.occurredAt) < Date.parse(contact.occurredAt)
          || (event.listingId !== undefined && event.listingId !== row.listingId)
          || (event.propertyId !== undefined && contact.propertyId !== undefined && event.propertyId !== contact.propertyId);
      });
      const allCrmContactsBySourceId = new Map(input.leads.flatMap((event) =>
        event.source === "crm" && event.stage === "CONTACT" && event.sourceRecordId
          ? [[event.sourceRecordId, event] as const] : []));
      const unlinkedPipelineEvents = input.leads.some((lead) => {
        if (lead.stage === "CONTACT" || lead.source !== "crm") return false;
        const origin = lead.originatingContactSourceRecordId
          ? allCrmContactsBySourceId.get(lead.originatingContactSourceRecordId) : undefined;
        const linkUnresolvable = !lead.originatingContactSourceRecordId || !origin
          || (!origin.listingId && !origin.propertyId);
        const mayBelongToListing = lead.listingId === row.listingId
          || (!lead.listingId && lead.propertyId !== undefined
            && propertyCouldBelongToListing(lead.propertyId, row.listingId, input.activeListingIdsByProperty, input.propertyIdByListing))
          || (!lead.listingId && !lead.propertyId);
        return linkUnresolvable && mayBelongToListing
          && Date.parse(lead.occurredAt) >= cohortStartAt && Date.parse(lead.occurredAt) <= maturityAt;
      });
      const propertyOnlyCohortContacts = input.leads.some((lead) => lead.stage === "CONTACT" && lead.source === "crm"
        && !lead.listingId && lead.propertyId !== undefined
        && propertyCouldBelongToListing(lead.propertyId, row.listingId, input.activeListingIdsByProperty, input.propertyIdByListing)
        && Date.parse(lead.occurredAt) >= dayStart && Date.parse(lead.occurredAt) < dayEnd);
      const unscopedCohortContacts = input.leads.some((lead) => lead.stage === "CONTACT" && lead.source === "crm"
        && !lead.listingId && !lead.propertyId
        && Date.parse(lead.occurredAt) >= dayStart && Date.parse(lead.occurredAt) < dayEnd);
      const duplicateContactIds = cohortContacts.some((contact) => !contact.sourceRecordId
        || input.leads.filter((event) => event.source === "crm" && event.sourceRecordId === contact.sourceRecordId).length !== 1);
      const qualifiedEvidenceComplete = nowMs >= maturityAt && Number.isFinite(leadWatermark) && leadWatermark >= maturityAt
        && !invalidLinkedPipelineEvent && !unlinkedPipelineEvents && !duplicateContactIds
        && !propertyOnlyCohortContacts && !unscopedCohortContacts && !invalidCohortContactIdentity;
      if (qualifiedEvidenceComplete) qualifiedLeadCompleteListingDays += 1;
      const countStage = (stage: LeadEvent["stage"]) => new Set(linkedPipelineEvents
        .filter((event) => event.stage === stage).map((event) => event.originatingContactSourceRecordId)).size;
      const crmContacts = qualifiedEvidenceComplete ? cohortContactIds.size : undefined;
      const qualifiedLeads = qualifiedEvidenceComplete ? countStage("QUALIFIED") : undefined;
      const viewings = qualifiedEvidenceComplete ? countStage("VIEWING") : undefined;
      const reservations = qualifiedEvidenceComplete ? countStage("RESERVATION") : undefined;
      const deals = qualifiedEvidenceComplete ? countStage("DEAL") : undefined;
      const lost = qualifiedEvidenceComplete ? countStage("LOST") : undefined;
      const cohortMaturesAt = iso(maturityAt);
      const financiallyMature = nowMs >= maturityAt && Number.isFinite(financialWatermark)
        && financialWatermark >= maturityAt && Number.isFinite(leadWatermark) && leadWatermark >= maturityAt;
      const propertyOnlyFinancialOutcomes = input.dealFinancialOutcomes.some((outcome) =>
        !outcome.listingId && Date.parse(outcome.occurredAt) >= dayStart
        && Date.parse(outcome.occurredAt) <= maturityAt
        && propertyCouldBelongToListing(outcome.propertyId, row.listingId, input.activeListingIdsByProperty, input.propertyIdByListing));
      const historicalIdentityAmbiguous = propertyOnlyCohortContacts || unscopedCohortContacts
        || invalidCohortContactIdentity || propertyOnlyFinancialOutcomes;
      const hasMaturedZeroDeals = listingSnapshot?.financialEvidence === "MATURED_ZERO_DEALS";
      const hasDirectMaturedMargin = listingSnapshot?.financialEvidence === "DIRECT_ONLY"
        && listingSnapshot.dealEconomics?.marginKopecks !== undefined;
      const financialEvidence = !historicalIdentityAmbiguous && (hasMaturedZeroDeals || hasDirectMaturedMargin)
        ? "MATURED" : financiallyMature ? "INCOMPLETE" : "IMMATURE";
      const marginKopecks = hasMaturedZeroDeals ? 0
        : hasDirectMaturedMargin ? listingSnapshot!.dealEconomics!.marginKopecks : undefined;
      if (financialEvidence === "MATURED") maturedFinancialDays += 1;
      observations.push({
        listingId: row.listingId,
        day: iso(dayStart),
        metricWindowId: row.id,
        statsCapturedAt: row.capturedAt,
        ...(row.spendKopecks === undefined ? {} : { spendKopecks: row.spendKopecks }),
        ...(row.views === undefined ? {} : { views: row.views }),
        ...(row.contacts === undefined ? {} : { contacts: row.contacts }),
        ...(crmContacts === undefined ? {} : { crmContacts }),
        ...(qualifiedLeads === undefined ? {} : { qualifiedLeads }),
        ...(viewings === undefined ? {} : { viewings }),
        ...(reservations === undefined ? {} : { reservations }),
        ...(deals === undefined ? {} : { deals }),
        ...(lost === undefined ? {} : { lost }),
        qualifiedLeadCoverage: qualifiedEvidenceComplete ? "COMPLETE" : "INCOMPLETE",
        ...(marginKopecks === undefined ? {} : { marginKopecks }),
        financialEvidence,
        cohortMaturesAt,
      });
    }
  }

  const signals: ListingTrendSignal[] = [];
  // Compare only fully matured CONTACT cohorts. Each period gets the same
  // 90-day follow-up horizon, avoiding right-censoring of recent leads.
  const cohortMaturityCutoff = todayStart - LEAD_TO_DEAL_MATURATION_DAYS * DAY_MS;
  const recentFrom = cohortMaturityCutoff - 7 * DAY_MS;
  const previousFrom = cohortMaturityCutoff - 14 * DAY_MS;
  const calendarRecentFrom = todayStart - 7 * DAY_MS;
  const calendarPreviousFrom = todayStart - 14 * DAY_MS;
  for (const listingId of listingIds) {
    const rows = observations.filter((row) => row.listingId === listingId);
    const previous = periodSummary(rows, previousFrom, recentFrom);
    const recent = periodSummary(rows, recentFrom, cohortMaturityCutoff);
    const calendarPrevious = periodSummary(rows, calendarPreviousFrom, calendarRecentFrom);
    const calendarRecent = periodSummary(rows, calendarRecentFrom, todayStart);
    const complete = (period: readonly DailyListingObservation[]) => period.length === 7
      && period.every((row) => row.spendKopecks !== undefined && row.crmContacts !== undefined
        && row.qualifiedLeads !== undefined && row.viewings !== undefined
        && row.reservations !== undefined && row.deals !== undefined && row.lost !== undefined
        && row.qualifiedLeadCoverage === "COMPLETE");
    if (complete(previous) && complete(recent)) {
      const previousContacts = previous.reduce((sum, row) => sum + (row.crmContacts ?? 0), 0);
      const recentContacts = recent.reduce((sum, row) => sum + (row.crmContacts ?? 0), 0);
      const previousLeads = previous.reduce((sum, row) => sum + row.qualifiedLeads!, 0);
      const recentLeads = recent.reduce((sum, row) => sum + row.qualifiedLeads!, 0);
      if (previousContacts >= minimumContacts && recentContacts >= minimumContacts) {
        const stageRates = [
          ["CONTACT_TO_QUALIFIED_RATE", "QUALIFIED", false],
          ["CONTACT_TO_VIEWING_RATE", "VIEWING", false],
          ["CONTACT_TO_RESERVATION_RATE", "RESERVATION", false],
          ["CONTACT_TO_DEAL_RATE", "DEAL", false],
          ["CONTACT_TO_LOST_EVENT_RATE", "LOST", true],
        ] as const;
        for (const [metric, field, worseningWhenHigher] of stageRates) {
          const previousCount = previous.reduce((sum, row) => sum + (row[field === "QUALIFIED" ? "qualifiedLeads"
            : field === "VIEWING" ? "viewings" : field === "RESERVATION" ? "reservations"
            : field === "DEAL" ? "deals" : "lost"] ?? 0), 0);
          const recentCount = recent.reduce((sum, row) => sum + (row[field === "QUALIFIED" ? "qualifiedLeads"
            : field === "VIEWING" ? "viewings" : field === "RESERVATION" ? "reservations"
            : field === "DEAL" ? "deals" : "lost"] ?? 0), 0);
          signals.push(compareRate(listingId, metric, previousCount / previousContacts, recentCount / recentContacts,
            { from: iso(previousFrom), to: iso(recentFrom), observations: 7 },
            { from: iso(recentFrom), to: iso(cohortMaturityCutoff), observations: 7 },
            "OBSERVATIONAL", worseningWhenHigher, threshold));
        }
      }
      if (previousLeads >= minimumQualified) {
        signals.push(compareRate(listingId, "QUALIFIED_LEAD_COUNT", previousLeads, recentLeads,
          { from: iso(previousFrom), to: iso(recentFrom), observations: 7, qualifiedLeads: previousLeads },
          { from: iso(recentFrom), to: iso(cohortMaturityCutoff), observations: 7, qualifiedLeads: recentLeads },
          "OBSERVATIONAL", false, threshold));
        if (recentLeads >= minimumQualified) {
          const previousSpend = previous.reduce((sum, row) => sum + row.spendKopecks!, 0);
          const recentSpend = recent.reduce((sum, row) => sum + row.spendKopecks!, 0);
          if (previousSpend > 0 && recentSpend > 0) {
            signals.push(compareRate(listingId, "CPQL", previousSpend / previousLeads, recentSpend / recentLeads,
              { from: iso(previousFrom), to: iso(recentFrom), observations: 7, qualifiedLeads: previousLeads },
              { from: iso(recentFrom), to: iso(cohortMaturityCutoff), observations: 7, qualifiedLeads: recentLeads },
              "OBSERVATIONAL", true, threshold));
          }
        }
      }
    }
    const conversionComplete = (period: readonly DailyListingObservation[]) => period.length === 7
      && period.every((row) => row.views !== undefined && row.contacts !== undefined);
    if (conversionComplete(calendarPrevious) && conversionComplete(calendarRecent)) {
      const previousViews = calendarPrevious.reduce((sum, row) => sum + row.views!, 0);
      const recentViews = calendarRecent.reduce((sum, row) => sum + row.views!, 0);
      const previousContacts = calendarPrevious.reduce((sum, row) => sum + row.contacts!, 0);
      const recentContacts = calendarRecent.reduce((sum, row) => sum + row.contacts!, 0);
      if (previousViews >= minimumViews && recentViews >= minimumViews && previousContacts > 0) {
        signals.push(compareRate(listingId, "VIEW_TO_CONTACT_RATE", previousContacts / previousViews, recentContacts / recentViews,
          { from: iso(calendarPreviousFrom), to: iso(calendarRecentFrom), observations: 7 },
          { from: iso(calendarRecentFrom), to: iso(todayStart), observations: 7 },
          "OBSERVATIONAL", false, threshold));
      }
    }
    const matured = rows.filter((row) => row.financialEvidence === "MATURED" && row.spendKopecks !== undefined && row.marginKopecks !== undefined)
      .sort((a, b) => Date.parse(a.day) - Date.parse(b.day));
    if (matured.length >= 14) {
      const prior = matured.slice(-14, -7);
      const latest = matured.slice(-7);
      const consecutive = (period: readonly DailyListingObservation[]) => period.every((row, index) =>
        index === 0 || Date.parse(row.day) - Date.parse(period[index - 1]!.day) === DAY_MS);
      if (prior.length === 7 && latest.length === 7 && consecutive(prior) && consecutive(latest)
        && Date.parse(latest[0]!.day) - Date.parse(prior[6]!.day) === DAY_MS) {
        const priorSpend = prior.reduce((sum, row) => sum + row.spendKopecks!, 0);
        const latestSpend = latest.reduce((sum, row) => sum + row.spendKopecks!, 0);
        if (priorSpend > 0 && latestSpend > 0) {
          const priorNet = prior.reduce((sum, row) => sum + row.marginKopecks! - row.spendKopecks!, 0) / priorSpend;
          const latestNet = latest.reduce((sum, row) => sum + row.marginKopecks! - row.spendKopecks!, 0) / latestSpend;
          if (priorNet !== 0) signals.push(compareRate(listingId, "NET_CONTRIBUTION_PER_SPEND", priorNet, latestNet,
            { from: prior[0]!.day, to: iso(Date.parse(prior[6]!.day) + DAY_MS), observations: 7 },
            { from: latest[0]!.day, to: iso(Date.parse(latest[6]!.day) + DAY_MS), observations: 7 },
            "MATURED_FINANCIAL_COHORT", false, threshold));
        }
      }
    }
  }

  const limitations = [
    "portfolio_trends_withheld_without_historical_inventory_snapshots",
    "signals_are_observational_not_causal",
    "crm_pipeline_cohort_counts_require_explicit_originating_contact_links",
    "crm_pipeline_and_financial_cohorts_require_the_same_fixed_90_day_follow_up",
    "only_exact_utc_day_avito_windows_are_eligible",
    "trend_scope_contains_only_listings_in_the_loaded_analytics_dataset",
  ];
  if (!signals.length) limitations.push("insufficient_complete_non_overlapping_periods_for_trend_signals");
  return {
    generatedAt: input.generatedAt,
    status: signals.length ? "SIGNALS_AVAILABLE" : "INSUFFICIENT_DATA",
    observationUnit: "LISTING_UTC_DAY",
    cohortMaturationDays: LEAD_TO_DEAL_MATURATION_DAYS,
    observations,
    signals,
    coverage: {
      exactDailyWindows, missingSpendWindows, qualifiedLeadCompleteListingDays, maturedFinancialDays,
      listingsWithSignals: new Set(signals.map((row) => row.listingId)).size,
    },
    limitations,
  };
}
