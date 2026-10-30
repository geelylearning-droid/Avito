export type CpxBudgetType = "1d" | "7d" | "30d";

export interface CpxManualMutation {
  itemID: number;
  actionTypeID: number;
  bidPenny: number;
  limitPenny?: number | null;
}

export interface CpxAutoMutation {
  itemID: number;
  actionTypeID: number;
  budgetPenny: number;
  budgetType: CpxBudgetType;
}

export interface CpxRemoveMutation {
  itemID: number;
}

export type CpxMutationPayload = CpxManualMutation | CpxAutoMutation | CpxRemoveMutation;

function positiveInteger(value: number, field: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(field + " must be a positive safe integer");
  return value;
}

function nonNegativeMoney(value: number, field: string): number {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(field + " must be a non-negative safe integer");
  return value;
}

export function buildCpxManualMutation(input: CpxManualMutation): CpxManualMutation {
  return {
    itemID: positiveInteger(input.itemID, "itemID"),
    actionTypeID: positiveInteger(input.actionTypeID, "actionTypeID"),
    bidPenny: nonNegativeMoney(input.bidPenny, "bidPenny"),
    ...(input.limitPenny === undefined ? {} : { limitPenny: input.limitPenny === null ? null : nonNegativeMoney(input.limitPenny, "limitPenny") }),
  };
}

export function buildCpxAutoMutation(input: CpxAutoMutation): CpxAutoMutation {
  if (!["1d", "7d", "30d"].includes(input.budgetType)) throw new Error("budgetType must be 1d, 7d or 30d");
  return {
    itemID: positiveInteger(input.itemID, "itemID"),
    actionTypeID: positiveInteger(input.actionTypeID, "actionTypeID"),
    budgetPenny: nonNegativeMoney(input.budgetPenny, "budgetPenny"),
    budgetType: input.budgetType,
  };
}

export function buildCpxRemoveMutation(input: CpxRemoveMutation): CpxRemoveMutation {
  return { itemID: positiveInteger(input.itemID, "itemID") };
}
