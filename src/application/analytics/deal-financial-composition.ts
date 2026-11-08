export interface DealFinancialCompositionInput {
  commissionRevenueKopecks?: number;
  directDealCostsKopecks?: number;
  managerCompensationKopecks?: number;
  partnerPayoutKopecks?: number;
  otherAgencyCostsKopecks?: number;
}

export type DealFinancialComponent =
  | "commissionRevenueKopecks"
  | "directDealCostsKopecks"
  | "managerCompensationKopecks"
  | "partnerPayoutKopecks"
  | "otherAgencyCostsKopecks";

export interface DealFinancialCompositionResult {
  status: "COMPLETE" | "INCOMPLETE";
  commissionRevenueKopecks?: number;
  directDealCostsKopecks?: number;
  managerCompensationKopecks?: number;
  partnerPayoutKopecks?: number;
  otherAgencyCostsKopecks?: number;
  totalDirectCostsKopecks?: number;
  agencyContributionMarginKopecks?: number;
  missingComponents: DealFinancialComponent[];
  formula: "COMMISSION_REVENUE_MINUS_DIRECT_COSTS_MANAGER_COMPENSATION_PARTNER_PAYOUT_AND_OTHER_AGENCY_COSTS";
}

const COMPONENTS: readonly DealFinancialComponent[] = [
  "commissionRevenueKopecks",
  "directDealCostsKopecks",
  "managerCompensationKopecks",
  "partnerPayoutKopecks",
  "otherAgencyCostsKopecks",
];

/**
 * Derives agency contribution margin only from an explicit, complete deal
 * composition. An omitted component is unknown, never an implicit zero.
 * All values are non-negative RUB kopecks; refunds/reversals must be normalized
 * by the source adapter into the appropriate finalized component amount.
 */
export function calculateAgencyContributionMargin(
  input: DealFinancialCompositionInput,
): DealFinancialCompositionResult {
  for (const component of COMPONENTS) {
    const value = input[component];
    if (value !== undefined && (!Number.isSafeInteger(value) || value < 0)) {
      throw new Error(`Invalid financial component: ${component} must be a non-negative safe integer`);
    }
  }

  const missingComponents = COMPONENTS.filter((component) => input[component] === undefined);
  const present = Object.fromEntries(
    COMPONENTS.filter((component) => input[component] !== undefined)
      .map((component) => [component, input[component]]),
  ) as Pick<DealFinancialCompositionResult,
    "commissionRevenueKopecks" | "directDealCostsKopecks" | "managerCompensationKopecks"
    | "partnerPayoutKopecks" | "otherAgencyCostsKopecks">;

  if (missingComponents.length > 0) {
    return {
      status: "INCOMPLETE",
      ...present,
      missingComponents,
      formula: "COMMISSION_REVENUE_MINUS_DIRECT_COSTS_MANAGER_COMPENSATION_PARTNER_PAYOUT_AND_OTHER_AGENCY_COSTS",
    };
  }

  const revenue = input.commissionRevenueKopecks!;
  const costs = [
    input.directDealCostsKopecks!,
    input.managerCompensationKopecks!,
    input.partnerPayoutKopecks!,
    input.otherAgencyCostsKopecks!,
  ];
  const totalDirectCostsKopecks = costs.reduce((sum, value) => {
    const next = sum + value;
    if (!Number.isSafeInteger(next)) throw new Error("Total deal costs exceed safe integer precision");
    return next;
  }, 0);
  const agencyContributionMarginKopecks = revenue - totalDirectCostsKopecks;
  if (!Number.isSafeInteger(agencyContributionMarginKopecks)) {
    throw new Error("Agency contribution margin exceeds safe integer precision");
  }

  return {
    status: "COMPLETE",
    ...present,
    totalDirectCostsKopecks,
    agencyContributionMarginKopecks,
    missingComponents: [],
    formula: "COMMISSION_REVENUE_MINUS_DIRECT_COSTS_MANAGER_COMPENSATION_PARTNER_PAYOUT_AND_OTHER_AGENCY_COSTS",
  };
}
