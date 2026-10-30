import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCpxAutoMutation,
  buildCpxManualMutation,
  buildCpxRemoveMutation,
} from "../src/integrations/avito/cpx-contract.js";

test("builds the exact manual CPX payload shape", () => {
  assert.deepEqual(buildCpxManualMutation({
    itemID: 123456,
    actionTypeID: 5,
    bidPenny: 700,
    limitPenny: 50000,
  }), { itemID:123456, actionTypeID:5, bidPenny:700, limitPenny:50000 });
});

test("builds the exact auto CPX payload shape", () => {
  assert.deepEqual(buildCpxAutoMutation({
    itemID: 123456,
    actionTypeID: 5,
    budgetPenny: 50000,
    budgetType: "7d",
  }), { itemID:123456, actionTypeID:5, budgetPenny:50000, budgetType:"7d" });
});

test("builds the exact remove CPX payload shape", () => {
  assert.deepEqual(buildCpxRemoveMutation({ itemID:123456 }), { itemID:123456 });
});

test("CPX payload builders fail closed on invalid money and budget period", () => {
  assert.throws(() => buildCpxManualMutation({ itemID:123456, actionTypeID:5, bidPenny:-1 }), /bidPenny/);
  assert.throws(() => buildCpxAutoMutation({ itemID:123456, actionTypeID:5, budgetPenny:50000, budgetType:"2d" as "7d" }), /budgetType/);
  assert.throws(() => buildCpxRemoveMutation({ itemID:0 }), /itemID/);
});
