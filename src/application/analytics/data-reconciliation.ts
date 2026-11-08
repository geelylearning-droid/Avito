import type { DailyAgentDataset } from "../agent/daily-agent-data-provider.js";
import { buildEconomicSnapshot } from "../analytics/economic-snapshot.js";
import type { DealFinancialOutcome, LeadEvent } from "../../domain/model.js";

export type ReconciliationBlockerCode =
  | "NO_AVITO_EVIDENCE" | "SPEND_COVERAGE_GAP" | "CONTACT_ID_MISSING"
  | "FINANCIAL_LINK_MISSING" | "FINANCIAL_LINK_UNKNOWN" | "FINANCIAL_LINK_INVALID"
  | "DUPLICATE_LEAD_SOURCE_ID" | "DUPLICATE_FINANCIAL_SOURCE_ID" | "DUPLICATE_FINANCIAL_DEAL_ID"
  | "LEAD_WATERMARK_MISSING" | "LEAD_WATERMARK_BEHIND"
  | "FINANCIAL_WATERMARK_MISSING" | "FINANCIAL_WATERMARK_BEHIND"
  | "COHORT_NOT_MATURED" | "COHORT_INCOMPLETE"
  | "AVITO_WINDOW_OVERLAP" | "AVITO_WINDOW_INVALID";

export interface ListingDataReconciliation {
  listingId: string;
  avitoWindows: number;
  avitoSpendWindows: number;
  overlappingAvitoWindowPairs: number;
  invalidAvitoWindows: number;
  latestAvitoCapturedAt?: string;
  avitoDataAgeSeconds?: number;
  crmContacts: number;
  contactsMissingSourceId: number;
  linkedFinancialOutcomes: number;
  financialOutcomesMissingLeadLink: number;
  financialOutcomesWithUnknownLead: number;
  financialOutcomesWithInvalidLead: number;
  duplicateLeadSourceIdGroups: number;
  duplicateFinancialSourceIdGroups: number;
  duplicateFinancialDealIdGroups: number;
  cohortMaturesAt?: string;
  cohortMatured: boolean;
  leadWatermarkThroughExposure: boolean;
  financialWatermarkThroughMaturity: boolean;
  financialEvidence: "DIRECT_ONLY" | "MATURED_ZERO_DEALS" | "INCOMPLETE_COHORT";
  unitEconomicsStatus: "FULL_ROMI" | "DOWNSTREAM_PROXY" | "PLATFORM_ONLY" | "INSUFFICIENT_DATA";
  readiness: "ECONOMICS_READY" | "OBSERVATION_ONLY" | "BLOCKED";
  blockers: Array<{ code: ReconciliationBlockerCode; message: string }>;
}

export interface DataReconciliationReport {
  generatedAt: string;
  portfolio: {
    listings: number; listingsWithAvitoEvidence: number; listingsWithSpendEvidence: number;
    inventorySourceAvailable: boolean; activeInventoryListings?: number; activeListingsWithContent?: number;
    activeListingsMissingContent?: number; activeContentCoveragePercent?: number;
    experimentListings?: number; experimentListingsMissingContent?: number;
    activeListingsMissingContentIds?: string[];
    activeListingsWithNonAvailablePropertyIds?: string[];
    activeListingsWithMissingPropertyIds?: string[];
    propertiesWithMultipleActiveListings?: Array<{propertyId:string;listingIds:string[]}>;
    propertiesWithMultipleActiveListingsCount?: number;
    listingStateCounts?: Record<string,number>;
    unknownListingStates?: string[];
    orphanContentVersionCount?: number;
    agencyOwnershipVerification?: "NOT_CONFIGURED" | "VERIFIED";
    listingsWithOverlappingAvitoWindows: number; listingsWithInvalidAvitoWindows: number;
    latestAvitoCapturedAt?: string; avitoDataAgeSeconds?: number;
    crmContactEvents: number; contactsMissingSourceId: number;
    ambiguousPropertyOnlyContacts: number; ambiguousPropertyOnlyFinancialOutcomes: number;
    ambiguousPropertyAttribution: Array<{propertyId:string;listingIds:string[];contactEvents:number;financialOutcomes:number}>;
    financialOutcomes: number;
    financialOutcomesMissingLeadLink: number; financialOutcomesWithUnknownLead: number; financialOutcomesWithInvalidLead: number;
    duplicateLeadSourceIdGroups: number; duplicateFinancialSourceIdGroups: number; duplicateFinancialDealIdGroups: number;
    listingsWithFullRomi: number; listingsWithIncompleteCohort: number;
    maturedZeroDealListings: number; listingsBlocked: number; listingsObservationOnly: number;
  };
  completeness: {
    leadsCompleteThrough?: string; financialsCompleteThrough?: string;
    leadsWatermarkPresent: boolean; financialsWatermarkPresent: boolean;
  };
  listings: ListingDataReconciliation[];
}

function validFinancialLeadReference(outcome: DealFinancialOutcome, lead: LeadEvent): boolean {
  return lead.source === "crm"
    && lead.stage === "CONTACT"
    && lead.personKey === outcome.personKey
    && Date.parse(lead.occurredAt) <= Date.parse(outcome.occurredAt)
    && (!lead.listingId || !outcome.listingId || lead.listingId === outcome.listingId)
    && (!lead.propertyId || !outcome.propertyId || lead.propertyId === outcome.propertyId);
}

function countDuplicateGroups<T>(rows: readonly T[], keyOf: (row: T) => string | undefined): number {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = keyOf(row);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.values()].filter((count) => count > 1).length;
}

function watermarkReaches(watermark: string | undefined, boundary: string | undefined): boolean {
  if (!watermark || !boundary) return false;
  const watermarkMs = Date.parse(watermark);
  const boundaryMs = Date.parse(boundary);
  return Number.isFinite(watermarkMs) && Number.isFinite(boundaryMs) && watermarkMs >= boundaryMs;
}

function latestValidTimestamp(values: readonly string[]): string | undefined {
  return values.filter((value) => Number.isFinite(Date.parse(value))).reduce<string | undefined>(
    (latest, value) => !latest || Date.parse(value) > Date.parse(latest) ? value : latest,
    undefined,
  );
}

function propertyMatchesListing(propertyId: string | undefined, listingId: string,
  activeListingIdsByProperty: DailyAgentDataset["activeListingIdsByProperty"]): boolean {
  if (!propertyId) return false;
  const candidates = activeListingIdsByProperty?.get(propertyId) ?? [];
  return candidates.length === 1 && candidates[0] === listingId;
}

/** Evidence reconciliation only; this report does not claim causal incrementality. */
export function buildDataReconciliationReport(input: {
  dataset: DailyAgentDataset; generatedAt: string;
}): DataReconciliationReport {
  const { dataset, generatedAt } = input;
  const listingIds = dataset.items.map((item) => item.listing.id);
  const listingSet = new Set(listingIds);
  const avitoWindows = dataset.windows.filter((window) => window.source === "avito" && listingSet.has(window.listingId));
  const crmContacts = dataset.leads.filter((lead) => lead.source === "crm" && lead.stage === "CONTACT");
  const crmLeadSourceIdCounts = new Map<string, number>();
  for (const lead of dataset.leads) {
    if (lead.source === "crm" && lead.sourceRecordId) {
      crmLeadSourceIdCounts.set(lead.sourceRecordId, (crmLeadSourceIdCounts.get(lead.sourceRecordId) ?? 0) + 1);
    }
  }
  const crmLeadsBySourceId = new Set(crmLeadSourceIdCounts.keys());
  const crmLeadsBySourceRecordId = new Map<string, LeadEvent[]>();
  for (const lead of dataset.leads) {
    if (lead.source !== "crm" || !lead.sourceRecordId) continue;
    const rows = crmLeadsBySourceRecordId.get(lead.sourceRecordId) ?? [];
    rows.push(lead);
    crmLeadsBySourceRecordId.set(lead.sourceRecordId, rows);
  }
  const outcomes = dataset.dealFinancialOutcomes ?? [];
  // Property-only CRM records cannot be assigned to one listing when several active
  // Avito listings represent the same property. Keep them visible at portfolio level.
  const ambiguousPropertyAttribution = [...(dataset.activeListingIdsByProperty ?? new Map()).entries()]
    .filter(([, ids]) => ids.length > 1)
    .map(([propertyId, ids]) => {
      const contactEvents = crmContacts.filter((lead) => !lead.listingId && lead.propertyId === propertyId).length;
      const financialOutcomes = outcomes.filter((outcome) => !outcome.listingId && outcome.propertyId === propertyId).length;
      return { propertyId, listingIds: [...ids], contactEvents, financialOutcomes };
    })
    .filter((group) => group.contactEvents > 0 || group.financialOutcomes > 0);
  const ambiguousPropertyOnlyContacts = ambiguousPropertyAttribution.reduce((sum, group) => sum + group.contactEvents, 0);
  const ambiguousPropertyOnlyFinancialOutcomes = ambiguousPropertyAttribution.reduce((sum, group) => sum + group.financialOutcomes, 0);
  const financialSourceIdCounts = new Map<string, number>();
  const financialDealIdCounts = new Map<string, number>();
  for (const outcome of outcomes) {
    const sourceKey = `${outcome.source}:${outcome.sourceRecordId}`;
    financialSourceIdCounts.set(sourceKey, (financialSourceIdCounts.get(sourceKey) ?? 0) + 1);
    financialDealIdCounts.set(outcome.dealId, (financialDealIdCounts.get(outcome.dealId) ?? 0) + 1);
  }
  const getWindowDiagnostics = (windows: typeof avitoWindows) => {
    let overlappingPairs = 0;
    let invalidWindows = 0;
    for (const window of windows) {
      const fromMs = Date.parse(window.from);
      const toMs = Date.parse(window.to);
      if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || fromMs >= toMs) invalidWindows += 1;
    }
    for (let i = 0; i < windows.length; i += 1) {
      for (let j = i + 1; j < windows.length; j += 1) {
        const leftFrom = Date.parse(windows[i]!.from);
        const leftTo = Date.parse(windows[i]!.to);
        const rightFrom = Date.parse(windows[j]!.from);
        const rightTo = Date.parse(windows[j]!.to);
        if ([leftFrom, leftTo, rightFrom, rightTo].every(Number.isFinite)
          && Math.max(leftFrom, rightFrom) < Math.min(leftTo, rightTo)) overlappingPairs += 1;
      }
    }
    return { overlappingPairs, invalidWindows };
  };
  const latestAvitoCapturedAt = latestValidTimestamp(avitoWindows.map((window) => window.capturedAt));
  const generatedAtMs = Date.parse(generatedAt);
  const latestAvitoCapturedAtMs = latestAvitoCapturedAt ? Date.parse(latestAvitoCapturedAt) : Number.NaN;
  const portfolioAvitoDataAgeSeconds = Number.isFinite(generatedAtMs) && Number.isFinite(latestAvitoCapturedAtMs)
    ? Math.max(0, Math.floor((generatedAtMs - latestAvitoCapturedAtMs) / 1000)) : undefined;
  const outcomesMissingLeadLink = outcomes.filter((outcome) => !outcome.leadSourceRecordId);
  const outcomesWithUnknownLead = outcomes.filter((outcome) =>
    Boolean(outcome.leadSourceRecordId) && !crmLeadsBySourceId.has(outcome.leadSourceRecordId!));
  const outcomesWithInvalidLead = outcomes.filter((outcome) => {
    if (!outcome.leadSourceRecordId) return false;
    const matches = crmLeadsBySourceRecordId.get(outcome.leadSourceRecordId) ?? [];
    return matches.length === 1 && !validFinancialLeadReference(outcome, matches[0]!);
  });
  const duplicateLeadSourceIdGroups = countDuplicateGroups(
    dataset.leads.filter((lead) => lead.source === "crm"), (lead) => lead.sourceRecordId,
  );
  const duplicateFinancialSourceIdGroups = countDuplicateGroups(
    outcomes, (outcome) => `${outcome.source}:${outcome.sourceRecordId}`,
  );
  const duplicateFinancialDealIdGroups = countDuplicateGroups(outcomes, (outcome) => outcome.dealId);
  const economics = buildEconomicSnapshot({
    listingIds, windows: dataset.windows, leads: dataset.leads, dealFinancialOutcomes: outcomes,
    activeListingIdsByProperty: dataset.activeListingIdsByProperty,
    crmFinancialsCompleteThrough: dataset.crmFinancialsCompleteThrough,
    crmLeadsCompleteThrough: dataset.crmLeadsCompleteThrough, now: generatedAt,
  });

  const listings = listingIds.map((listingId): ListingDataReconciliation => {
    const item = economics.listings.get(listingId)!;
    const listingWindows = avitoWindows.filter((window) => window.listingId === listingId);
    const windowDiagnostics = getWindowDiagnostics(listingWindows);
    const listingLatestAvitoCapturedAt = latestValidTimestamp(listingWindows.map((window) => window.capturedAt));
    const listingLatestAvitoCapturedAtMs = listingLatestAvitoCapturedAt ? Date.parse(listingLatestAvitoCapturedAt) : Number.NaN;
    const listingAvitoDataAgeSeconds = Number.isFinite(generatedAtMs) && Number.isFinite(listingLatestAvitoCapturedAtMs)
      ? Math.max(0, Math.floor((generatedAtMs - listingLatestAvitoCapturedAtMs) / 1000)) : undefined;
    const listingLeadEvents = dataset.leads.filter((lead) => lead.source === "crm" && (lead.listingId === listingId
      || (!lead.listingId && propertyMatchesListing(lead.propertyId, listingId, dataset.activeListingIdsByProperty))));
    const listingContacts = crmContacts.filter((lead) => lead.listingId === listingId
      || (!lead.listingId && propertyMatchesListing(lead.propertyId, listingId, dataset.activeListingIdsByProperty)));
    const listingOutcomes = outcomes.filter((outcome) => outcome.listingId === listingId
      || (!outcome.listingId && propertyMatchesListing(outcome.propertyId, listingId, dataset.activeListingIdsByProperty)));
    const contactsMissingSourceId = listingContacts.filter((lead) => !lead.sourceRecordId).length;
    const financialOutcomesMissingLeadLink = listingOutcomes.filter((outcome) => !outcome.leadSourceRecordId).length;
    const financialOutcomesWithUnknownLead = listingOutcomes.filter((outcome) =>
      Boolean(outcome.leadSourceRecordId) && !crmLeadsBySourceId.has(outcome.leadSourceRecordId!)).length;
    const financialOutcomesWithInvalidLead = listingOutcomes.filter((outcome) => {
      if (!outcome.leadSourceRecordId) return false;
      const matches = crmLeadsBySourceRecordId.get(outcome.leadSourceRecordId) ?? [];
      return matches.length === 1 && !validFinancialLeadReference(outcome, matches[0]!);
    }).length;
    const listingDuplicateLeadSourceIdGroups = new Set(listingLeadEvents.flatMap((lead) =>
      lead.sourceRecordId && (crmLeadSourceIdCounts.get(lead.sourceRecordId) ?? 0) > 1 ? [lead.sourceRecordId] : [],
    )).size;
    const listingDuplicateFinancialSourceIdGroups = new Set(listingOutcomes.flatMap((outcome) => {
      const key = `${outcome.source}:${outcome.sourceRecordId}`;
      return (financialSourceIdCounts.get(key) ?? 0) > 1 ? [key] : [];
    })).size;
    const listingDuplicateFinancialDealIdGroups = new Set(listingOutcomes.flatMap((outcome) =>
      (financialDealIdCounts.get(outcome.dealId) ?? 0) > 1 ? [outcome.dealId] : [],
    )).size;
    const leadWatermarkThroughExposure = watermarkReaches(dataset.crmLeadsCompleteThrough, item.evidenceTo);
    const financialWatermarkThroughMaturity = watermarkReaches(dataset.crmFinancialsCompleteThrough, item.cohortMaturesAt);
    const cohortMatured = Boolean(item.cohortMaturesAt && watermarkReaches(generatedAt, item.cohortMaturesAt));
    const blockers: ListingDataReconciliation["blockers"] = [];
    if (listingWindows.length === 0) blockers.push({ code: "NO_AVITO_EVIDENCE", message: "Нет окон статистики Avito для объявления" });
    if (windowDiagnostics.overlappingPairs > 0) blockers.push({
      code: "AVITO_WINDOW_OVERLAP",
      message: `Обнаружено ${windowDiagnostics.overlappingPairs} пересекающихся пар окон Avito; метрики исключены из экономического расчёта`,
    });
    if (windowDiagnostics.invalidWindows > 0) blockers.push({
      code: "AVITO_WINDOW_INVALID",
      message: `Обнаружено ${windowDiagnostics.invalidWindows} окон Avito с некорректными временными границами`,
    });
    if (listingWindows.some((window) => window.spendKopecks === undefined)) blockers.push({ code: "SPEND_COVERAGE_GAP", message: "Не во всех окнах Avito подтверждены расходы" });
    if (contactsMissingSourceId) blockers.push({ code: "CONTACT_ID_MISSING", message: `У ${contactsMissingSourceId} обращений отсутствует стабильный CRM source ID` });
    if (financialOutcomesMissingLeadLink) blockers.push({ code: "FINANCIAL_LINK_MISSING", message: `У ${financialOutcomesMissingLeadLink} финансовых результатов нет ссылки на исходный лид` });
    if (financialOutcomesWithUnknownLead) blockers.push({ code: "FINANCIAL_LINK_UNKNOWN", message: `Для ${financialOutcomesWithUnknownLead} финансовых результатов исходный лид не найден` });
    if (financialOutcomesWithInvalidLead) blockers.push({ code: "FINANCIAL_LINK_INVALID", message: `У ${financialOutcomesWithInvalidLead} финансовых результатов ссылка ведёт не на исходный CONTACT или не совпадают данные лида` });
    if (listingDuplicateLeadSourceIdGroups) blockers.push({ code: "DUPLICATE_LEAD_SOURCE_ID", message: `Обнаружено ${listingDuplicateLeadSourceIdGroups} повторяющихся CRM lead source ID` });
    if (listingDuplicateFinancialSourceIdGroups) blockers.push({ code: "DUPLICATE_FINANCIAL_SOURCE_ID", message: `Обнаружено ${listingDuplicateFinancialSourceIdGroups} повторяющихся financial source ID` });
    if (listingDuplicateFinancialDealIdGroups) blockers.push({ code: "DUPLICATE_FINANCIAL_DEAL_ID", message: `Обнаружено ${listingDuplicateFinancialDealIdGroups} повторяющихся deal ID в финансовых результатах` });
    if (!dataset.crmLeadsCompleteThrough) blockers.push({ code: "LEAD_WATERMARK_MISSING", message: "Нет watermark полноты CRM-обращений" });
    else if (item.evidenceTo && !leadWatermarkThroughExposure) blockers.push({ code: "LEAD_WATERMARK_BEHIND", message: "Watermark CRM-обращений не покрывает конец окна Avito" });
    if (!dataset.crmFinancialsCompleteThrough) blockers.push({ code: "FINANCIAL_WATERMARK_MISSING", message: "Нет watermark полноты финансовых данных" });
    else if (item.cohortMaturesAt && !financialWatermarkThroughMaturity) blockers.push({ code: "FINANCIAL_WATERMARK_BEHIND", message: "Watermark финансов не достиг границы созревания когорты" });
    if (item.cohortMaturesAt && !cohortMatured) blockers.push({ code: "COHORT_NOT_MATURED", message: `Когорта созреет не раньше ${item.cohortMaturesAt}` });
    if (item.financialEvidence === "INCOMPLETE_COHORT") blockers.push({ code: "COHORT_INCOMPLETE", message: "Когорта обращений не имеет полного подтверждения или ещё не созрела" });
    const invalidAvitoEvidence = windowDiagnostics.overlappingPairs > 0 || windowDiagnostics.invalidWindows > 0;
    const readiness = item.unitEconomics.status === "FULL_ROMI" && blockers.length === 0
      ? "ECONOMICS_READY" as const
      : invalidAvitoEvidence ? "BLOCKED" as const
        : listingWindows.length > 0 && listingWindows.every((window) => window.spendKopecks !== undefined)
          ? "OBSERVATION_ONLY" as const : "BLOCKED" as const;
    return {
      listingId, avitoWindows: listingWindows.length,
      avitoSpendWindows: listingWindows.filter((window) => window.spendKopecks !== undefined).length,
      overlappingAvitoWindowPairs: windowDiagnostics.overlappingPairs,
      invalidAvitoWindows: windowDiagnostics.invalidWindows,
      ...(listingLatestAvitoCapturedAt ? { latestAvitoCapturedAt: listingLatestAvitoCapturedAt } : {}),
      ...(listingAvitoDataAgeSeconds !== undefined ? { avitoDataAgeSeconds: listingAvitoDataAgeSeconds } : {}),
      crmContacts: listingContacts.length, contactsMissingSourceId,
      linkedFinancialOutcomes: listingOutcomes.filter((outcome) => Boolean(outcome.leadSourceRecordId)).length,
      financialOutcomesMissingLeadLink, financialOutcomesWithUnknownLead, financialOutcomesWithInvalidLead,
      duplicateLeadSourceIdGroups: listingDuplicateLeadSourceIdGroups,
      duplicateFinancialSourceIdGroups: listingDuplicateFinancialSourceIdGroups,
      duplicateFinancialDealIdGroups: listingDuplicateFinancialDealIdGroups,
      ...(item.cohortMaturesAt ? { cohortMaturesAt: item.cohortMaturesAt } : {}),
      cohortMatured, leadWatermarkThroughExposure, financialWatermarkThroughMaturity,
      financialEvidence: item.financialEvidence, unitEconomicsStatus: item.unitEconomics.status,
      readiness, blockers,
    };
  });

  return {
    generatedAt,
    portfolio: {
      listings: listingIds.length,
      inventorySourceAvailable: Boolean(dataset.inventory),
      ...(dataset.inventory ? {
        activeInventoryListings: dataset.inventory.activeListingIds.length,
        activeListingsWithContent: dataset.inventory.activeListingIds.length - dataset.inventory.activeListingsMissingContentIds.length,
        activeListingsMissingContent: dataset.inventory.activeListingsMissingContentIds.length,
        activeContentCoveragePercent: dataset.inventory.activeListingIds.length === 0 ? 100
          : Math.round(((dataset.inventory.activeListingIds.length - dataset.inventory.activeListingsMissingContentIds.length)
            / dataset.inventory.activeListingIds.length) * 10000) / 100,
        experimentListings: dataset.inventory.experimentListingIds.length,
        experimentListingsMissingContent: dataset.inventory.experimentListingsMissingContentIds.length,
        activeListingsMissingContentIds: [...dataset.inventory.activeListingsMissingContentIds],
        activeListingsWithNonAvailablePropertyIds: [...(dataset.inventory.activeListingsWithNonAvailablePropertyIds ?? [])],
        activeListingsWithMissingPropertyIds: [...(dataset.inventory.activeListingsWithMissingPropertyIds ?? [])],
        propertiesWithMultipleActiveListings: (dataset.inventory.propertiesWithMultipleActiveListings ?? []).map((group) => ({propertyId:group.propertyId,listingIds:[...group.listingIds]})),
        propertiesWithMultipleActiveListingsCount: dataset.inventory.propertiesWithMultipleActiveListings?.length ?? 0,
        ...(dataset.inventory.listingStateCounts ? {listingStateCounts:{...dataset.inventory.listingStateCounts}} : {}),
        ...(dataset.inventory.listingStateCounts ? {unknownListingStates:Object.keys(dataset.inventory.listingStateCounts).filter((state) => !["DRAFT","VALIDATION","READY","PUBLISHED","MODERATION","ACTIVE","PROMOTED","EXPIRING","EXPIRED","REPUBLISH_REVIEW","REJECTED","BLOCKED","NEEDS_HUMAN_REVIEW","ARCHIVED"].includes(state))} : {}),
        orphanContentVersionCount: dataset.inventory.orphanContentVersionCount ?? 0,
        agencyOwnershipVerification: dataset.inventory.agencyOwnershipVerification ?? "NOT_CONFIGURED",
      } : {}),
      listingsWithAvitoEvidence: new Set(avitoWindows.map((window) => window.listingId)).size,
      listingsWithSpendEvidence: new Set(avitoWindows.filter((window) => window.spendKopecks !== undefined).map((window) => window.listingId)).size,
      listingsWithOverlappingAvitoWindows: listings.filter((listing) => listing.overlappingAvitoWindowPairs > 0).length,
      listingsWithInvalidAvitoWindows: listings.filter((listing) => listing.invalidAvitoWindows > 0).length,
      ...(latestAvitoCapturedAt ? { latestAvitoCapturedAt } : {}),
      ...(portfolioAvitoDataAgeSeconds !== undefined ? { avitoDataAgeSeconds: portfolioAvitoDataAgeSeconds } : {}),
      crmContactEvents: crmContacts.length,
      contactsMissingSourceId: crmContacts.filter((lead) => !lead.sourceRecordId).length,
      ambiguousPropertyOnlyContacts, ambiguousPropertyOnlyFinancialOutcomes,
      ambiguousPropertyAttribution,
      financialOutcomes: outcomes.length, financialOutcomesMissingLeadLink: outcomesMissingLeadLink.length,
      financialOutcomesWithUnknownLead: outcomesWithUnknownLead.length,
      financialOutcomesWithInvalidLead: outcomesWithInvalidLead.length,
      duplicateLeadSourceIdGroups, duplicateFinancialSourceIdGroups, duplicateFinancialDealIdGroups,
      listingsWithFullRomi: listings.filter((listing) => listing.unitEconomicsStatus === "FULL_ROMI").length,
      listingsWithIncompleteCohort: listings.filter((listing) => listing.financialEvidence === "INCOMPLETE_COHORT").length,
      maturedZeroDealListings: listings.filter((listing) => listing.financialEvidence === "MATURED_ZERO_DEALS").length,
      listingsBlocked: listings.filter((listing) => listing.readiness === "BLOCKED").length,
      listingsObservationOnly: listings.filter((listing) => listing.readiness === "OBSERVATION_ONLY").length,
    },
    completeness: {
      ...(dataset.crmLeadsCompleteThrough ? { leadsCompleteThrough: dataset.crmLeadsCompleteThrough } : {}),
      ...(dataset.crmFinancialsCompleteThrough ? { financialsCompleteThrough: dataset.crmFinancialsCompleteThrough } : {}),
      leadsWatermarkPresent: Boolean(dataset.crmLeadsCompleteThrough),
      financialsWatermarkPresent: Boolean(dataset.crmFinancialsCompleteThrough),
    },
    listings,
  };
}
