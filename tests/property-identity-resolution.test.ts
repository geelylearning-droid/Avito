import assert from "node:assert/strict";
import test from "node:test";
import {
  resolveApprovedPropertyIdentity,
  type ApprovedPropertyIdentityMapping,
  type PropertyIdentityReference,
} from "../src/application/ingestion/property-identity-resolution.js";

const reference: PropertyIdentityReference = {
  sourceKey: "agency-notion-properties-v1",
  sourceRecordId: "notion-page-001",
  sourceNamespace: "agency-main",
  externalPropertyKey: "object-001",
};
const mapping: ApprovedPropertyIdentityMapping = {
  ...reference,
  propertyId: "11111111-1111-4111-8111-111111111111",
  passportId: "22222222-2222-4222-8222-222222222222",
  status: "APPROVED",
  approvedByUserId: "33333333-3333-4333-8333-333333333333",
  approvedAt: "2026-12-17T10:00:00.000Z",
};

test("resolves one exact audited mapping", () => {
  assert.deepEqual(resolveApprovedPropertyIdentity(reference, [mapping]), {
    status: "RESOLVED",
    propertyId: mapping.propertyId,
    passportId: mapping.passportId,
  });
});

test("does not resolve a matching business key from another namespace or source record", () => {
  const otherNamespace = { ...mapping, sourceNamespace: "partner-agency" };
  const otherRecord = { ...mapping, sourceRecordId: "different-notion-page" };
  assert.deepEqual(resolveApprovedPropertyIdentity(reference, [otherNamespace, otherRecord]), {
    status: "UNRESOLVED",
    reason: "NO_APPROVED_MAPPING",
  });
});

test("blocks duplicate exact mappings instead of choosing latest or first", () => {
  assert.deepEqual(resolveApprovedPropertyIdentity(reference, [mapping, mapping]), {
    status: "BLOCKED",
    reason: "MAPPING_CONFLICT",
  });
});

test("blocks pending and revoked mappings", () => {
  assert.deepEqual(resolveApprovedPropertyIdentity(reference, [{ ...mapping, status: "PENDING_REVIEW" }]), {
    status: "BLOCKED",
    reason: "MAPPING_NOT_APPROVED",
  });
  assert.deepEqual(resolveApprovedPropertyIdentity(reference, [{ ...mapping, status: "REVOKED" }]), {
    status: "BLOCKED",
    reason: "MAPPING_NOT_APPROVED",
  });
});

test("requires approval actor, timestamp and valid canonical UUID targets", () => {
  assert.deepEqual(resolveApprovedPropertyIdentity(reference, [{ ...mapping, approvedByUserId: undefined }]), {
    status: "BLOCKED",
    reason: "MAPPING_AUDIT_INCOMPLETE",
  });
  assert.deepEqual(resolveApprovedPropertyIdentity(reference, [{ ...mapping, propertyId: "not-a-uuid" }]), {
    status: "BLOCKED",
    reason: "MAPPING_TARGET_INVALID",
  });
});

test("rejects incomplete source references before lookup", () => {
  assert.deepEqual(resolveApprovedPropertyIdentity({ ...reference, sourceNamespace: "" }, [mapping]), {
    status: "UNRESOLVED",
    reason: "REFERENCE_INCOMPLETE",
  });
});


test("fails closed when the registry contains an incomplete record", () => {
  assert.deepEqual(resolveApprovedPropertyIdentity(reference, [{ ...mapping, sourceRecordId: "" }]), {
    status: "BLOCKED",
    reason: "MAPPING_AUDIT_INCOMPLETE",
  });
});


test("rejects malformed null registry entries without throwing", () => {
  assert.deepEqual(resolveApprovedPropertyIdentity(reference, [null as unknown as ApprovedPropertyIdentityMapping]), {
    status: "BLOCKED",
    reason: "MAPPING_AUDIT_INCOMPLETE",
  });
});
