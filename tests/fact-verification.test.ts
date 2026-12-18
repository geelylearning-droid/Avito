import assert from "node:assert/strict";
import test from "node:test";
import { verifyFactForListingClaim, verifyDraftClaims, type FactVerificationDb } from "../src/application/content/fact-verification.js";

class VerificationDb implements FactVerificationDb {
  constructor(private readonly rows: any[]) {}
  async query(sql: string, params: unknown[] = []): Promise<{ rows: any[] }> {
    assert.match(sql, /property_fact_reviews/);
    assert.equal(params.length, 1);
    return { rows: this.rows };
  }
}

const now = new Date("2026-12-16T12:00:00.000Z");
function row(overrides: Record<string, unknown> = {}) {
  return {
    id: "fact-1", status: "confirmed", field_key: "area", valid_until: null,
    verified_at: "2026-12-16T10:00:00.000Z", latest_review_at: "2026-12-16T10:00:00.000Z",
    evidence_id: "evidence-1", observed_at: "2026-12-15T12:00:00.000Z",
    evidence_role: "supports", source_url: "https://developer.example/object",
    source_record_id: null, access_review_status: "approved",
    latest_review_decision: "confirm", latest_review_status: "confirmed", active_value_count: 1,
    ...overrides,
  };
}

test("approved registered source plus fresh supporting evidence is eligible", async () => {
  const result = await verifyFactForListingClaim(new VerificationDb([row()]), "fact-1", { asOf: now });
  assert.equal(result.eligible, true);
  assert.deepEqual(result.reasons, []);
  assert.equal(result.evidence.trustedSupporting, 1);
});

test("unapproved source cannot support a listing claim", async () => {
  const result = await verifyFactForListingClaim(new VerificationDb([row({ access_review_status: "pending" })]), "fact-1", { asOf: now });
  assert.equal(result.eligible, false);
  assert.ok(result.reasons.includes("source_access_not_approved"));
  assert.ok(result.reasons.includes("no_trusted_supporting_evidence"));
});

test("manual passport evidence requires a completed human confirmation", async () => {
  const passport = row({ source_url: "passport-document:property-1:passport-1#field=area", access_review_status: null });
  const accepted = await verifyFactForListingClaim(new VerificationDb([passport]), "fact-1", { asOf: now });
  assert.equal(accepted.eligible, true);
  const unreviewed = await verifyFactForListingClaim(new VerificationDb([row({
    source_url: "passport-document:property-1:passport-1#field=area",
    access_review_status: null, latest_review_decision: null, latest_review_status: null,
  })]), "fact-1", { asOf: now });
  assert.equal(unreviewed.eligible, false);
  assert.ok(unreviewed.reasons.includes("manual_review_missing"));
  assert.ok(!unreviewed.reasons.includes("source_access_not_approved"));
});

test("contradictory trusted evidence blocks eligibility", async () => {
  const result = await verifyFactForListingClaim(new VerificationDb([
    row(), row({ evidence_id: "evidence-2", evidence_role: "contradicts" }),
  ]), "fact-1", { asOf: now });
  assert.equal(result.eligible, false);
  assert.ok(result.reasons.includes("contradictory_evidence"));
});

test("pending facts, expired facts and missing evidence fail closed", async () => {
  const pending = await verifyFactForListingClaim(new VerificationDb([row({ status: "pending_review" })]), "fact-1", { asOf: now });
  assert.ok(pending.reasons.includes("not_confirmed"));
  const expired = await verifyFactForListingClaim(new VerificationDb([row({ valid_until: "2026-12-16T11:59:59.000Z" })]), "fact-1", { asOf: now });
  assert.ok(expired.reasons.includes("expired"));
  const empty = await verifyFactForListingClaim(new VerificationDb([row({ evidence_id: null })]), "fact-1", { asOf: now });
  assert.ok(empty.reasons.includes("no_evidence"));
});

test("future-dated and over-age evidence are not trusted", async () => {
  const future = await verifyFactForListingClaim(new VerificationDb([row({ observed_at: "2026-12-17T00:00:00.000Z" })]), "fact-1", { asOf: now });
  assert.ok(future.reasons.includes("future_dated_evidence"));
  const old = await verifyFactForListingClaim(new VerificationDb([row({ observed_at: "2025-01-01T00:00:00.000Z" })]), "fact-1", {
    asOf: now, maxEvidenceAgeDaysByField: { area: 180 },
  });
  assert.ok(old.reasons.includes("evidence_too_old"));
});

test("unknown fact IDs return a safe ineligible result", async () => {
  const result = await verifyFactForListingClaim(new VerificationDb([]), "missing", { asOf: now });
  assert.equal(result.status, "unknown");
  assert.deepEqual(result.reasons, ["fact_not_found"]);
});

test("invalid evidence age policy is rejected", async () => {
  await assert.rejects(() => verifyFactForListingClaim(new VerificationDb([row()]), "fact-1", {
    asOf: now, maxEvidenceAgeDaysByField: { area: -1 },
  }), /non-negative number/);
});


class DraftClaimsDb implements FactVerificationDb {
  constructor(private readonly factRows: any[], private readonly evidenceRows: any[]) {}
  async query(sql: string, params: unknown[] = []): Promise<{ rows: any[] }> {
    if (sql.startsWith("SELECT id, field_key, normalized_value")) {
      assert.deepEqual(params, ["property-1"]);
      return { rows: this.factRows };
    }
    assert.match(sql, /property_fact_reviews/);
    return { rows: this.evidenceRows };
  }
}

test("draft claims must exactly match a verified fact in the same property", async () => {
  const db = new DraftClaimsDb(
    [{ id: "fact-1", field_key: "area", normalized_value: "47.15" }],
    [row()],
  );
  const [accepted, missing] = await verifyDraftClaims(db, "property-1", [
    { key: "areaM2", value: 47.15 },
    { key: "areaM2", value: 50 },
  ], { asOf: now });
  assert.equal(accepted?.eligible, true);
  assert.equal(accepted?.factId, "fact-1");
  assert.equal(missing?.eligible, false);
  assert.ok(missing?.reasons.includes("no_matching_property_fact"));
});

test("draft claims remain blocked when their PKP fact is pending or conflicting", async () => {
  const pendingDb = new DraftClaimsDb(
    [{ id: "fact-1", field_key: "area", normalized_value: "47.15" }],
    [row({ status: "pending_review" })],
  );
  const [pending] = await verifyDraftClaims(pendingDb, "property-1", [
    { key: "areaM2", value: 47.15 },
  ], { asOf: now });
  assert.ok(pending?.reasons.includes("not_confirmed"));

  const conflictDb = new DraftClaimsDb(
    [{ id: "fact-1", field_key: "area", normalized_value: "47.15" }],
    [row({ active_value_count: 2 })],
  );
  const [conflict] = await verifyDraftClaims(conflictDb, "property-1", [
    { key: "areaM2", value: 47.15 },
  ], { asOf: now });
  assert.ok(conflict?.reasons.includes("competing_values"));
});

test("unsupported draft fields fail closed instead of trusting client provenance", async () => {
  const result = await verifyDraftClaims(new DraftClaimsDb([], []), "property-1", [
    { key: "inventedFeature", value: "Панорамный вид" },
  ], { asOf: now });
  assert.equal(result[0]?.eligible, false);
  assert.ok(result[0]?.reasons.includes("no_matching_property_fact"));
});


test("confirmed-looking facts without a human review timestamp are blocked", async () => {
  const result = await verifyFactForListingClaim(new VerificationDb([row({
    verified_at: null, latest_review_at: null,
    latest_review_decision: null, latest_review_status: null,
  })]), "fact-1", { asOf: now });
  assert.equal(result.eligible, false);
  assert.ok(result.reasons.includes("verification_timestamp_missing"));
  assert.ok(result.reasons.includes("human_review_missing"));
});


test("volatile price and transport facts use conservative default evidence age limits", async () => {
  const oldPrice = await verifyFactForListingClaim(new VerificationDb([row({
    field_key: "price", observed_at: "2026-12-01T00:00:00.000Z",
  })]), "fact-1", { asOf: now });
  assert.ok(oldPrice.reasons.includes("evidence_too_old"));

  const oldTransport = await verifyFactForListingClaim(new VerificationDb([row({
    field_key: "transport1", observed_at: "2026-08-01T00:00:00.000Z",
  })]), "fact-1", { asOf: now });
  assert.ok(oldTransport.reasons.includes("evidence_too_old"));
});
