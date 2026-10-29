import assert from "node:assert/strict";
import test from "node:test";
import { AVITO_OPERATIONS, requireExecutableOperation } from "../src/integrations/avito/operation-registry.js";

test("only exact account identity operation is executable", () => {
  requireExecutableOperation(AVITO_OPERATIONS.accountIdentity);
  assert.equal(AVITO_OPERATIONS.accountIdentity.path, "/core/v1/accounts/self");
});

test("paid promotion remains disabled until exact official contract is imported", () => {
  assert.throws(
    () => requireExecutableOperation(AVITO_OPERATIONS.cpxSetManual),
    /not executable/,
  );
});

test("publication remains disabled instead of guessing an endpoint", () => {
  assert.throws(
    () => requireExecutableOperation(AVITO_OPERATIONS.autoloadUpload),
    /not executable/,
  );
});
