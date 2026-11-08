import assert from "node:assert/strict";
import test from "node:test";
import { reconcileDealFinancialOutcomes } from "../src/application/analytics/financial-reconciliation.js";

const through = "2026-11-08T00:00:00.000Z";
const crm = [{ dealId: "deal-1", occurredAt: "2026-11-01T10:00:00.000Z", revenueKopecks: 500000, marginKopecks: 120000 }];
const accounting = [{ sourceKey: "ledger-a", sourceRecordId: "entry-1", dealId: "deal-1",
  occurredAt: "2026-11-01T10:00:00.000Z", revenueKopecks: 500000, marginKopecks: 120000 }];

test("matching amounts do not become authorized until source authority is verified", () => {
  const report = reconcileDealFinancialOutcomes({ sourceKey: "ledger-a", authorityStatus: "UNVERIFIED",
    accountingCompleteThrough: through, requiredThrough: through, crmDeals: crm, accountingDeals: accounting });
  assert.equal(report.status, "NOT_AUTHORIZED");
  assert.equal(report.completeness, "COMPLETE");
  assert.equal(report.matchedDealCount, 1);
});

test("verified source and complete watermark allow a clean reconciliation", () => {
  const report = reconcileDealFinancialOutcomes({ sourceKey: "ledger-a", authorityStatus: "VERIFIED",
    accountingCompleteThrough: through, requiredThrough: through, crmDeals: crm, accountingDeals: accounting });
  assert.equal(report.status, "RECONCILED");
});

test("amount mismatches remain discrepancies and never overwrite CRM values", () => {
  const report = reconcileDealFinancialOutcomes({ sourceKey: "ledger-a", authorityStatus: "VERIFIED",
    accountingCompleteThrough: through, requiredThrough: through, crmDeals: crm,
    accountingDeals: [{ ...accounting[0]!, marginKopecks: 110000 }] });
  assert.equal(report.status, "DISCREPANCY");
  assert.equal(report.amountMismatches, 1);
  assert.equal(report.rows[0]?.crmMarginKopecks, 120000);
  assert.equal(report.rows[0]?.accountingMarginKopecks, 110000);
});

test("missing rows are not interpreted as zero and an incomplete watermark blocks reconciliation", () => {
  const report = reconcileDealFinancialOutcomes({ sourceKey: "ledger-a", authorityStatus: "VERIFIED",
    accountingCompleteThrough: "2026-10-31T00:00:00.000Z", requiredThrough: through, crmDeals: crm, accountingDeals: [] });
  assert.equal(report.status, "INCOMPLETE");
  assert.equal(report.missingInAccounting, 1);
  assert.equal(report.rows[0]?.crmMarginKopecks, 120000);
});

test("duplicate deal identities on either side are reported as ambiguous", () => {
  const report = reconcileDealFinancialOutcomes({ sourceKey: "ledger-a", authorityStatus: "VERIFIED",
    accountingCompleteThrough: through, requiredThrough: through, crmDeals: [...crm, ...crm],
    accountingDeals: accounting });
  assert.equal(report.status, "DISCREPANCY");
  assert.equal(report.duplicateIdentityGroups, 1);
});

test("same deal ID with different timestamps is not reconciled", () => {
  const report = reconcileDealFinancialOutcomes({ sourceKey: "ledger-a", authorityStatus: "VERIFIED",
    accountingCompleteThrough: through, requiredThrough: through, crmDeals: crm,
    accountingDeals: [{ ...accounting[0]!, occurredAt: "2026-11-01T11:00:00.000Z" }] });
  assert.equal(report.status, "DISCREPANCY");
  assert.equal(report.dateMismatches, 1);
});


test("report exposes the exact comparison period instead of implying an all-time reconciliation", () => {
  const from = "2026-08-01T00:00:00.000Z";
  const report = reconcileDealFinancialOutcomes({ sourceKey: "ledger-a", authorityStatus: "VERIFIED",
    accountingCompleteThrough: through, comparisonFrom: from, requiredThrough: through,
    crmDeals: crm, accountingDeals: accounting });
  assert.deepEqual(report.comparisonPeriod, { from, to: through });
});

test("negative revenue is rejected as invalid financial evidence", () => {
  assert.throws(() => reconcileDealFinancialOutcomes({ sourceKey: "ledger-a", authorityStatus: "VERIFIED",
    accountingCompleteThrough: through, requiredThrough: through,
    crmDeals: [{ ...crm[0]!, revenueKopecks: -1 }], accountingDeals: accounting }),
  /invalid deal record/);
  assert.throws(() => reconcileDealFinancialOutcomes({ sourceKey: "ledger-a", authorityStatus: "VERIFIED",
    accountingCompleteThrough: through, requiredThrough: through,
    crmDeals: crm, accountingDeals: [{ ...accounting[0]!, revenueKopecks: -1 }] }),
  /invalid or wrong-source deal record/);
});

test("comparison period cannot begin after its upper boundary", () => {
  assert.throws(() => reconcileDealFinancialOutcomes({ sourceKey: "ledger-a", authorityStatus: "VERIFIED",
    comparisonFrom: "2026-11-09T00:00:00.000Z", requiredThrough: through,
    crmDeals: [], accountingDeals: [] }), /comparisonFrom/);
});
