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

test("Autoload publication and status operations remain fail-closed before account acceptance", () => {
  for (const operation of [
    AVITO_OPERATIONS.autoloadUpload,
    AVITO_OPERATIONS.autoloadUploads,
    AVITO_OPERATIONS.autoloadCurrent,
    AVITO_OPERATIONS.autoloadCurrentItems,
    AVITO_OPERATIONS.autoloadLastSuccessful,
    AVITO_OPERATIONS.autoloadLastSuccessfulItems,
  ]) {
    assert.equal(operation.executable, false);
    assert.throws(() => requireExecutableOperation(operation), /not executable/);
  }
  assert.equal(AVITO_OPERATIONS.autoloadUpload.mutation, true);
  assert.equal(AVITO_OPERATIONS.autoloadUploads.operationId, "getUploads");
  assert.equal(AVITO_OPERATIONS.autoloadCurrent.operationId, "getCurrentUpload");
  assert.equal(AVITO_OPERATIONS.autoloadCurrentItems.operationId, "getCurrentUploadItems");
  assert.equal(AVITO_OPERATIONS.autoloadLastSuccessful.operationId, "getLastSuccessfulUpload");
  assert.equal(AVITO_OPERATIONS.autoloadLastSuccessfulItems.operationId, "getLastSuccessfulUploadItems");
  assert.equal(AVITO_OPERATIONS.autoloadCurrent.mutation, false);
  assert.equal(AVITO_OPERATIONS.autoloadUploads.path, "/autoload/v4/uploads");
  assert.equal(AVITO_OPERATIONS.autoloadCurrent.path, "/autoload/v4/uploads/current");
  assert.equal(AVITO_OPERATIONS.autoloadCurrentItems.path, "/autoload/v4/uploads/current/items");
  assert.equal(AVITO_OPERATIONS.autoloadLastSuccessful.path, "/autoload/v4/uploads/last_successful");
  assert.equal(AVITO_OPERATIONS.autoloadLastSuccessfulItems.path, "/autoload/v4/uploads/last_successful/items");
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
