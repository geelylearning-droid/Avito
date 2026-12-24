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

test("Messenger endpoints remain non-executable until real-estate account entitlement is verified", () => {
  for (const operation of [
    AVITO_OPERATIONS.messengerChats,
    AVITO_OPERATIONS.messengerMessages,
    AVITO_OPERATIONS.messengerSendText,
    AVITO_OPERATIONS.messengerWebhookSubscribe,
  ]) {
    assert.equal(operation.evidence, "CONFIRMED_SCHEMA_AUDIT");
    assert.equal(operation.executable, false);
    assert.throws(() => requireExecutableOperation(operation), /not executable/);
  }
  assert.equal(AVITO_OPERATIONS.messengerSendText.mutation, true);
  assert.equal(AVITO_OPERATIONS.messengerWebhookSubscribe.mutation, true);
});

test("Avito Autoload category documentation endpoints are read-only and executable", () => {
  for (const operation of [AVITO_OPERATIONS.autoloadCategoryTree, AVITO_OPERATIONS.autoloadCategoryFields]) {
    requireExecutableOperation(operation);
    assert.equal(operation.method, "GET");
    assert.equal(operation.mutation, false);
    assert.equal(operation.financial, false);
  }
  assert.equal(AVITO_OPERATIONS.autoloadCategoryTree.path, "/autoload/v1/user-docs/tree");
  assert.equal(AVITO_OPERATIONS.autoloadCategoryFields.path, "/autoload/v1/user-docs/node/{node_slug}/fields");
});


test("Autoload v4 status reads remain fail-closed until authorized-account acceptance", () => {
  for (const operation of [
    AVITO_OPERATIONS.autoloadUploads,
    AVITO_OPERATIONS.autoloadCurrent,
    AVITO_OPERATIONS.autoloadCurrentItems,
    AVITO_OPERATIONS.autoloadLastSuccessful,
    AVITO_OPERATIONS.autoloadLastSuccessfulItems,
  ]) {
    assert.equal(operation.mutation, false);
    assert.equal(operation.financial, false);
    assert.equal(operation.executable, false);
    assert.throws(() => requireExecutableOperation(operation), /not executable/);
  }
  assert.equal(AVITO_OPERATIONS.autoloadUploads.path, "/autoload/v4/uploads");
  assert.equal(AVITO_OPERATIONS.autoloadCurrent.path, "/autoload/v4/uploads/current");
  assert.equal(AVITO_OPERATIONS.autoloadCurrentItems.path, "/autoload/v4/uploads/current/items");
  assert.equal(AVITO_OPERATIONS.autoloadLastSuccessful.path, "/autoload/v4/uploads/last_successful");
  assert.equal(AVITO_OPERATIONS.autoloadLastSuccessfulItems.path, "/autoload/v4/uploads/last_successful/items");
});
