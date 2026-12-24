import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServer as createTcpServer } from "node:net";
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";
import { isMigrationFile } from "../src/infrastructure/db/migration-file-filter.js";
import { PostgresContentStudioStore } from "../src/infrastructure/db/postgres-content-studio-store.js";
import { PostgresPropertyPassportStore } from "../src/infrastructure/db/postgres-property-passport-store.js";
import { PostgresPropertyResearchStore } from "../src/infrastructure/db/postgres-property-research-store.js";
import { PostgresAgentProfileStore } from "../src/infrastructure/db/postgres-agent-profile-store.js";
import { PostgresAvitoConversationStore } from "../src/infrastructure/db/postgres-avito-conversation-store.js";
import { readAvitoConversationMessages } from "../src/application/ingestion/avito-conversation-reader.js";
import { decryptAvitoValue, encryptAvitoValue, fingerprintAvitoBody } from "../src/application/ingestion/avito-conversation-storage.js";
import type { PropertyPassportVersion } from "../src/domain/property-passport.js";
import { approvePropertyPassportVersion } from "../src/application/property/approve-property-passport-version.js";
import type { ContentVersion, Property } from "../src/domain/model.js";
import { generateNewBuildVariantsFromLatestPassport } from "../src/application/content/passport-newbuild-copywriter.js";
import type { CopywriterModel } from "../src/application/content/ai-copywriter.js";

const baseUrl = process.env.TEST_DATABASE_URL?.trim();

function databaseUrl(base: string, database: string): string {
  const url = new URL(base);
  url.pathname = "/" + database;
  return url.toString();
}

async function runMigrations(url: string): Promise<{ code: number | null; output: string }> {
  const child = spawn(process.execPath, ["--import", "tsx", "scripts/migrate.ts"], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: url },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout?.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
  child.stderr?.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
  const code = await new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  return { code, output };
}

async function reserveLocalPort(): Promise<number> {
  const listener = createTcpServer();
  await new Promise<void>((resolve, reject) => {
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", resolve);
  });
  const address = listener.address();
  assert.ok(address && typeof address === "object");
  const port = address.port;
  await new Promise<void>((resolve, reject) => {
    listener.close(error => error ? reject(error) : resolve());
  });
  return port;
}

async function stopChild(child: ReturnType<typeof spawn>): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise<void>(resolve => {
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 5_000);
    child.once("exit", () => {
      clearTimeout(timeout);
      resolve();
    });
    child.kill("SIGTERM");
  });
}

test("full migration chain installs cleanly and passport registry is immutable/idempotent", {
  skip: !baseUrl ? "TEST_DATABASE_URL is not configured" : false,
  timeout: 240_000,
}, async () => {
  const parsed = new URL(baseUrl!);
  const baseDatabase = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  assert.match(baseDatabase, /test/i, "TEST_DATABASE_URL must point to a test database");
  assert.ok(["localhost", "127.0.0.1"].includes(parsed.hostname),
    "migration acceptance is restricted to localhost PostgreSQL");

  const database = "passport_migration_test_" + randomUUID().replace(/-/g, "");
  const url = databaseUrl(baseUrl!, database);
  const admin = new pg.Pool({ connectionString: baseUrl!, max: 1 });

  try {
    await admin.query('CREATE DATABASE "' + database + '"');
    const expectedFiles = (await readdir(resolve("migrations"))).filter(isMigrationFile).sort();
    assert.ok(expectedFiles.includes("0055_property_passport_storage.sql"));
    assert.ok(expectedFiles.includes("0056_property_passport_upload_artifacts.sql"));
    assert.ok(expectedFiles.includes("0057_property_passport_fact_registry.sql"));
    assert.ok(expectedFiles.includes("0058_content_critic_feedback.sql"));
    assert.ok(expectedFiles.includes("0059_content_operator_reviews.sql"));
    assert.ok(expectedFiles.includes("0061_newbuild_batch_checkpoints.sql"));
    assert.ok(expectedFiles.includes("0062_newbuild_batch_context_recovery.sql"));
    assert.ok(expectedFiles.includes("0063_newbuild_batch_lease_fencing.sql"));
    assert.ok(expectedFiles.includes("0064_newbuild_batch_lease_expiry.sql"));
    assert.ok(expectedFiles.includes("0067_content_studio_agent_profile.sql"));
    assert.ok(expectedFiles.includes("0068_avito_conversations.sql"));
    assert.ok(expectedFiles.includes("0069_avito_conversation_identifier_envelopes.sql"));
    assert.ok(expectedFiles.includes("0070_avito_conversation_identifier_envelope_constraints.sql"));
    assert.ok(expectedFiles.includes("0071_avito_webhook_inbox.sql"));
    assert.ok(expectedFiles.includes("0072_avito_conversation_history_completeness.sql"));

    const first = await runMigrations(url);
    assert.equal(first.code, 0, "fresh-database migration run failed:\n" + first.output);

    const pool = new pg.Pool({ connectionString: url, max: 1 });
    let firstSnapshot: Array<{ filename: string; checksum: string }> = [];
    try {
      const applied = await pool.query<{ filename: string; checksum: string }>(
        "SELECT filename, checksum FROM schema_migrations ORDER BY filename",
      );
      firstSnapshot = applied.rows;
      assert.deepEqual(firstSnapshot.map(row => row.filename), expectedFiles,
        "every migration must be applied in deterministic filename order");
      assert.ok(firstSnapshot.every(row => /^[0-9a-f]{64}$/.test(row.checksum)),
        "every applied migration must have a persisted SHA-256 checksum");

      const requiredTables = [
        "property_passport_versions",
        "property_source_artifacts",
        "property_passport_upload_artifacts",
        "property_passport_subjects",
        "property_passport_sources",
        "property_passport_artifacts",
        "property_passport_evidence",
        "property_passport_facts",
        "property_passport_applicability",
        "property_passport_applicability_targets",
        "property_passport_media",
        "content_critic_feedback",
        "content_operator_reviews",
        "newbuild_batch_runs",
        "newbuild_batch_lot_checkpoints",
        "content_studio_agent_profile",
        "avito_conversations",
        "avito_conversation_messages",
        "avito_conversation_sync_state",
        "avito_conversation_sync_runs",
      ];
      const tables = await pool.query<{ table_name: string }>(
        "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'",
      );
      const tableNames = new Set(tables.rows.map(row => row.table_name));
      for (const table of requiredTables) {
        assert.ok(tableNames.has(table), "missing migrated passport table " + table);
      }

      const conversationStore = new PostgresAvitoConversationStore(pool);
      const encryptionKey = Buffer.from("0123456789abcdef0123456789abcdef", "utf8");
      const chatId = randomUUID();
      const conversationId = randomUUID();
      const chatRefHash = "a".repeat(64);
      await conversationStore.saveConversation({
        id: conversationId, avitoAccountId: 123456, conversationRefHash: chatRefHash,
        providerChatId: encryptAvitoValue(chatId, encryptionKey, "test-k1", `avito-chat:123456:${chatRefHash}`),
        listingId: randomUUID(), listingExternalItemId: "SYNTHETIC-ITEM-1",
        chatType: "u2i", providerCreatedAt: "2026-12-23T10:00:00.000Z",
        providerUpdatedAt: "2026-12-23T10:01:00.000Z",
      });
      const messageId = randomUUID();
      const messageBody = JSON.stringify({ text: "Synthetic private message body" });
      const message = {
        id: messageId, conversationId, messageRefHash: "b".repeat(64),
        providerMessageId: encryptAvitoValue("synthetic-provider-message-id", encryptionKey, "test-k1",
          `avito-message-id:${conversationId}:${"b".repeat(64)}`),
        direction: "in" as const, contentType: "text",
        occurredAt: "2026-12-23T10:01:00.000Z",
        body: encryptAvitoValue(messageBody, encryptionKey, "test-k1",
          `avito-message-body:${conversationId}:${"b".repeat(64)}`),
        bodyFingerprint: fingerprintAvitoBody(messageBody, encryptionKey),
        safeMetadata: { source: "synthetic-fixture", language: "ru" },
      };
      assert.equal(await conversationStore.saveMessage(message), "INSERTED");
      assert.equal(await conversationStore.saveMessage({
        ...message,
        body: encryptAvitoValue(messageBody, encryptionKey, "test-k1",
          `avito-message-body:${conversationId}:${"b".repeat(64)}`),
      }), "ALREADY_EXISTS", "same message retry must be idempotent despite fresh AES-GCM nonce");

      const conversationPage = await conversationStore.listConversations({
        avitoAccountId: 123456, limit: 20, offset: 0,
      });
      assert.equal(conversationPage.length, 1);
      assert.equal(conversationPage[0]?.id, conversationId);
      const messagePage = await conversationStore.listMessages({
        conversationId, limit: 20, offset: 0,
      });
      assert.equal(messagePage.length, 1);
      assert.equal(messagePage[0]?.id, messageId);
      const readableMessages = await readAvitoConversationMessages(conversationStore, {
        conversation: conversationPage[0]!, encryptionKey, encryptionKeyVersion: "test-k1", limit: 20, offset: 0,
      });
      assert.deepEqual(readableMessages[0]?.content, { text: "Synthetic private message body" });

      const chatEnvelope = await pool.query<{ provider_chat_id_ciphertext: Buffer; provider_chat_id_nonce: Buffer; provider_chat_id_auth_tag: Buffer; provider_chat_id_key_version: string }>(
        "SELECT provider_chat_id_ciphertext,provider_chat_id_nonce,provider_chat_id_auth_tag,provider_chat_id_key_version FROM avito_conversations WHERE id=$1",
        [conversationId],
      );
      assert.equal(chatEnvelope.rows[0]?.provider_chat_id_nonce.length, 12);
      assert.equal(chatEnvelope.rows[0]?.provider_chat_id_auth_tag.length, 16);
      assert.equal(chatEnvelope.rows[0]?.provider_chat_id_key_version, "test-k1");
      assert.equal(decryptAvitoValue({
        ciphertext: chatEnvelope.rows[0]!.provider_chat_id_ciphertext,
        nonce: chatEnvelope.rows[0]!.provider_chat_id_nonce,
        authTag: chatEnvelope.rows[0]!.provider_chat_id_auth_tag,
        keyVersion: chatEnvelope.rows[0]!.provider_chat_id_key_version,
      }, encryptionKey, `avito-chat:123456:${chatRefHash}`), chatId);
      await assert.rejects(
        () => pool.query("UPDATE avito_conversations SET provider_chat_id_nonce=NULL WHERE id=$1", [conversationId]),
        /check constraint/i,
        "identifier encryption envelope must reject partially missing nonce/tag/version",
      );
      const messageEnvelope = await pool.query<{ provider_message_id_ciphertext: Buffer; provider_message_id_nonce: Buffer; provider_message_id_auth_tag: Buffer; provider_message_id_key_version: string }>(
        "SELECT provider_message_id_ciphertext,provider_message_id_nonce,provider_message_id_auth_tag,provider_message_id_key_version FROM avito_conversation_messages WHERE id=$1",
        [messageId],
      );
      assert.equal(messageEnvelope.rows[0]?.provider_message_id_nonce.length, 12);
      assert.equal(messageEnvelope.rows[0]?.provider_message_id_auth_tag.length, 16);
      assert.equal(messageEnvelope.rows[0]?.provider_message_id_key_version, "test-k1");
      assert.equal(decryptAvitoValue({
        ciphertext: messageEnvelope.rows[0]!.provider_message_id_ciphertext,
        nonce: messageEnvelope.rows[0]!.provider_message_id_nonce,
        authTag: messageEnvelope.rows[0]!.provider_message_id_auth_tag,
        keyVersion: messageEnvelope.rows[0]!.provider_message_id_key_version,
      }, encryptionKey, `avito-message-id:${conversationId}:b${"b".repeat(63)}`), "synthetic-provider-message-id");
      await assert.rejects(
        () => pool.query("UPDATE avito_conversation_messages SET provider_message_id_auth_tag=NULL WHERE id=$1", [messageId]),
        /check constraint/i,
        "message identifier envelope must reject partial encryption metadata",
      );

      const leaseNow = "2026-12-23T10:00:00.000Z";
      await conversationStore.startSyncRun({
        id: "00000000-0000-4000-8000-000000000068", avitoAccountId: 123456, startedAt: leaseNow,
      });
      assert.equal(await conversationStore.claimSyncLease({
        avitoAccountId: 123456, owner: "00000000-0000-4000-8000-000000000068", now: leaseNow, expiresAt: "2026-12-23T10:05:00.000Z",
      }), true);
      assert.equal(await conversationStore.claimSyncLease({
        avitoAccountId: 123456, owner: "00000000-0000-4000-8000-000000000069", now: leaseNow, expiresAt: "2026-12-23T10:05:00.000Z",
      }), false, "a concurrent sync owner must not steal an active lease");
      assert.equal(await conversationStore.completeSync({
        avitoAccountId: 123456, owner: "00000000-0000-4000-8000-000000000068", completedAt: "2026-12-23T10:02:00.000Z",
        lastObservedMessageAt: "2026-12-23T10:01:00.000Z",
      }), true);
      await conversationStore.finishSyncRun({
        id: "00000000-0000-4000-8000-000000000068", status: "SUCCEEDED",
        completedAt: "2026-12-23T10:02:00.000Z", chatsRequested: 100, chatsReceived: 1,
        messagesReceived: 1, messagesSaved: 1,
      });
      await conversationStore.startSyncRun({
        id: "00000000-0000-4000-8000-000000000069", avitoAccountId: 123456,
        startedAt: "2026-12-23T10:03:00.000Z",
      });
      assert.equal(await conversationStore.claimSyncLease({
        avitoAccountId: 123456, owner: "00000000-0000-4000-8000-000000000069", now: "2026-12-23T10:03:00.000Z", expiresAt: "2026-12-23T10:08:00.000Z",
      }), true, "a completed sync releases its lease");

      // Simulate process death: run B remains RUNNING and its account lease expires.
      await conversationStore.startSyncRun({
        id: "00000000-0000-4000-8000-000000000070", avitoAccountId: 123456,
        startedAt: "2026-12-23T10:09:00.000Z",
      });
      assert.equal(await conversationStore.claimSyncLease({
        avitoAccountId: 123456, owner: "00000000-0000-4000-8000-000000000070",
        now: "2026-12-23T10:09:00.000Z", expiresAt: "2026-12-23T10:14:00.000Z",
      }), true, "a new process can reclaim an expired account lease");
      const recoveredRun = await pool.query<{ status: string; error_code: string | null }>(
        "SELECT status,error_code FROM avito_conversation_sync_runs WHERE id=$1",
        ["00000000-0000-4000-8000-000000000069"],
      );
      assert.equal(recoveredRun.rows[0]?.status, "FAILED");
      assert.equal(recoveredRun.rows[0]?.error_code, "WORKER_RESTART_RECOVERY");
      assert.equal(await conversationStore.completeSync({
        avitoAccountId: 123456, owner: "00000000-0000-4000-8000-000000000070",
        completedAt: "2026-12-23T10:10:00.000Z",
      }), true);
      await conversationStore.finishSyncRun({
        id: "00000000-0000-4000-8000-000000000070", status: "SUCCEEDED",
        completedAt: "2026-12-23T10:10:00.000Z", chatsRequested: 0, chatsReceived: 0,
        messagesReceived: 0, messagesSaved: 0,
      });
      await assert.rejects(() => conversationStore.saveMessage({
        ...message, direction: "out",
      }), /conflicts with an existing stored message/);
      const persistedConversation = await pool.query<{ provider_chat_id_ciphertext: Buffer }>(
        "SELECT provider_chat_id_ciphertext FROM avito_conversations WHERE id=$1", [conversationId],
      );
      assert.notEqual(persistedConversation.rows[0]?.provider_chat_id_ciphertext.toString("utf8"), chatId,
        "provider chat ID must not be stored in plaintext");
      const persistedMessage = await pool.query<{ body_ciphertext: Buffer }>(
        "SELECT body_ciphertext FROM avito_conversation_messages WHERE id=$1", [messageId],
      );
      assert.notEqual(persistedMessage.rows[0]?.body_ciphertext.toString("utf8"), messageBody,
        "message body must not be stored in plaintext");

      const agentProfileStore = new PostgresAgentProfileStore(pool);
      const savedAgentProfile = await agentProfileStore.save({
        fullName: "Синтетический Агент",
        role: "Специалист по новостройкам",
        companyName: "Тестовое агентство",
        responsibility: "Подбор квартиры и сопровождение покупки",
      });
      assert.equal(savedAgentProfile.fullName, "Синтетический Агент");
      assert.equal((await agentProfileStore.get())?.responsibility, "Подбор квартиры и сопровождение покупки",
        "the single-operator profile must round-trip through the migrated PostgreSQL table");

      const batchContextColumn = await pool.query<{ column_name: string }>(
        "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='newbuild_batch_runs' AND column_name='generation_context'",
      );
      assert.equal(batchContextColumn.rowCount, 1, "batch runs must persist generation context for process recovery");

      const batchLeaseExpiryColumn = await pool.query<{ column_name: string }>(
        "SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='newbuild_batch_lot_checkpoints' AND column_name='lease_expires_at'",
      );
      assert.equal(batchLeaseExpiryColumn.rowCount, 1, "batch leases must persist explicit expiry independently of attempt start time");

      const views = await pool.query<{ table_name: string }>(
        "SELECT table_name FROM information_schema.views WHERE table_schema='public' AND table_name='property_passport_latest_facts'",
      );
      assert.equal(views.rowCount, 1, "migration 0057 must create the latest-facts read view");

      const immutableTables = [
        "property_passport_versions",
        "property_source_artifacts",
        "property_passport_upload_artifacts",
        "property_passport_subjects",
        "property_passport_sources",
        "property_passport_artifacts",
        "property_passport_evidence",
        "property_passport_facts",
        "property_passport_applicability",
        "property_passport_applicability_targets",
        "property_passport_media",
        "content_critic_feedback",
        "content_operator_reviews",
      ];
      const triggerRows = await pool.query<{ event_object_table: string; trigger_name: string }>(
        "SELECT DISTINCT event_object_table, trigger_name FROM information_schema.triggers WHERE trigger_schema='public'",
      );
      const triggerKeys = new Set(triggerRows.rows.map(row => row.event_object_table + "." + row.trigger_name));
      for (const table of immutableTables) {
        assert.ok(triggerKeys.has(table + "." + table + "_immutable"),
          "missing append-only trigger for " + table);
      }

      // Exercise the existing Content Studio store against the migrated PostgreSQL
      // schema, not a query mock. All records are isolated to this disposable DB.
      const propertyId = randomUUID();
      const createdAt = new Date().toISOString();
      const property: Property = {
        id: propertyId, propertyType: "APARTMENT", status: "AVAILABLE",
        complex: "Synthetic acceptance complex", address: "Test address, no real listing",
        rooms: 1, areaM2: 38.5, floor: 4, floorsTotal: 12, priceKopecks: 850000000,
        features: ["synthetic feature"], advantages: ["synthetic advantage"],
        disadvantages: [], infrastructureFacts: [], transportFacts: [],
        targetAudiences: ["first-time buyer"],
        provenance: { area: { source: "operator", sourceRecordId: "SYN-SUV-001",
          observedAt: createdAt, evidenceReference: "synthetic-evidence-area" } },
        createdAt, updatedAt: createdAt,
      };
      const claimProvenance = { source: "operator" as const, sourceRecordId: "SYN-SUV-001",
        observedAt: createdAt, evidenceReference: "synthetic-evidence-area" };
      const versions: ContentVersion[] = ["FACT_FIRST", "LIFESTYLE", "INVESTMENT"].map(angle => ({
        id: randomUUID(), propertyId, title: "Synthetic title " + angle,
        description: "Synthetic description " + angle, audience: "first-time buyer",
        sellingPoints: ["synthetic advantage"],
        claims: [{ claim: "Area is 38.5 m²", provenance: claimProvenance }],
        generator: { provider: "test", model: "fixture", promptVersion: "acceptance-v1", displayedCharacteristics: ["Комнат: 1", "Площадь: 38,5 м²", "Этаж: 4"] },
        complianceStatus: "REVIEW", createdAt,
      }));
      const store = new PostgresContentStudioStore(pool);
      assert.equal(await store.saveDraft(property, versions), true);
      const storedObject = await store.getObject(propertyId);
      assert.ok(storedObject, "saved object must be readable from PostgreSQL");
      assert.equal(storedObject.id, propertyId);
      assert.equal(storedObject.complex, property.complex);
      assert.equal(storedObject.rooms, 1);
      assert.equal(storedObject.area, 38.5);
      assert.ok((await store.listObjects()).some(item => item.id === propertyId));
      const persistedVersions = await store.listVersions(propertyId);
      assert.equal(persistedVersions.length, 3, "all variants must survive database round-trip");
      const persistedClaim = persistedVersions[0]?.claims[0];
      assert.equal(persistedClaim?.provenance.sourceRecordId, "SYN-SUV-001");
      assert.equal(persistedClaim?.provenance.evidenceReference, "synthetic-evidence-area");
      assert.equal(persistedVersions[0]?.complianceStatus, "REVIEW");
      assert.deepEqual(persistedVersions[0]?.generator?.displayedCharacteristics,
        ["Комнат: 1", "Площадь: 38,5 м²", "Этаж: 4"],
        "structured Avito characteristics must survive the PostgreSQL JSONB round-trip");

      const approvalVersion: ContentVersion = {
        id: randomUUID(), propertyId, title: "Approval-ready synthetic title",
        description: "Approval-ready synthetic description", audience: "first-time buyer",
        sellingPoints: ["synthetic advantage"],
        claims: [{ claim: "Area is 38.5 m²", provenance: claimProvenance }],
        generator: {
          provider: "test", model: "fixture", promptVersion: "acceptance-v1",
          newBuildAcceptance: {
            status: "READY", score: 10, maximumScore: 10, threshold: 9,
            hardBlockers: [], managerQuestions: [],
          },
        },
        complianceStatus: "PASSED", createdAt,
      };
      assert.equal(await store.saveDraft(property, [approvalVersion]), true);
      const selectedId = persistedVersions[0]!.id;
      assert.equal(await store.selectVersion(propertyId, selectedId), true);
      assert.equal((await store.listVersions(propertyId)).find(v => v.id === selectedId)?.selected, true);
      const editedId = await store.updateVersion(selectedId, "Edited synthetic title", "Edited synthetic description");
      assert.ok(editedId);
      const afterEdit = await store.listVersions(propertyId);
      const edited = afterEdit.find(v => v.id === editedId);
      assert.ok(edited, "edited version must be readable after commit");
      assert.equal(edited.complianceStatus, "REVIEW");
      assert.equal((edited.generator as unknown as Record<string, unknown> | undefined)?.editedFromVersionId, selectedId);

      assert.ok(afterEdit.some(v => v.id === selectedId), "original version must remain in history");
      const editedApprovalId = await store.updateVersion(
        approvalVersion.id,
        "Changed approval-ready title",
        "Changed approval-ready description",
      );
      assert.ok(editedApprovalId);
      const editedApproval = (await store.listVersions(propertyId)).find(v => v.id === editedApprovalId);
      assert.ok(editedApproval);
      assert.equal(editedApproval.complianceStatus, "REVIEW");
      assert.equal(editedApproval.generator?.newBuildAcceptance, undefined,
        "a raw history edit must not inherit stale New Build Acceptance");
      const feedback = await store.recordCriticFeedback({
        contentVersionId: selectedId,
        issueCode: "angle_buyer_goal_supports_investment_angle",
        route: "BUYER_STRATEGY",
        severity: "REVIEW",
        excerpt: "Это инвестиция",
        reason: "Угол не совпадает с задачей покупателя.",
        suggestedAction: "Верните аргументацию к Buyer Brief.",
        decision: "REJECTED",
        rationale: "Покупатель ищет первое жильё для себя.",
        reviewerLabel: "Synthetic operator",
      });
      const storedFeedback = await store.listCriticFeedback(selectedId);
      assert.equal(storedFeedback.length, 1);
      assert.equal(storedFeedback[0]?.id, feedback.id);
      assert.equal(storedFeedback[0]?.decision, "REJECTED");
      assert.equal(storedFeedback[0]?.route, "BUYER_STRATEGY");

      // A passport-backed edit must fail closed if its source snapshot is no longer latest.
      // Keep the original content version in the same disposable database so the HTTP
      // route proves it refuses stale lineage before creating a successor.
      const staleEditPassportId = "stale-edit-passport-" + randomUUID();
      const staleEditOriginalId = randomUUID();
      for (const versionNumber of [1, 2]) {
        await pool.query(
          "INSERT INTO property_passport_versions (version_id,passport_id,version,status,snapshot,created_at,created_by) VALUES ($1,$2,$3,'DRAFT','{}'::jsonb,now(),'migration-test')",
          ["stale-edit-snapshot-" + versionNumber + "-" + randomUUID(), staleEditPassportId, versionNumber],
        );
      }
      const staleEditOriginal: ContentVersion = {
        id: staleEditOriginalId,
        propertyId,
        title: "Stale passport edit source",
        description: "Original content tied to passport snapshot one.",
        sellingPoints: [],
        claims: [{ claim: "Area is 38.5 m²", provenance: claimProvenance }],
        generator: {
          provider: "test",
          model: "fixture",
          promptVersion: "acceptance-v1",
          passportId: staleEditPassportId,
          passportVersion: 1,
          selectedLotId: propertyId,
          angle: "FACT_FIRST",
          constructionStage: "UNDER_CONSTRUCTION",
        },
        complianceStatus: "REVIEW",
        createdAt,
      };
      assert.equal(await store.saveDraft(property, [staleEditOriginal]), true);

      const passportId = "migration-passport-" + randomUUID();
      await pool.query(
        "INSERT INTO property_passport_versions (version_id,passport_id,version,status,snapshot,created_at,created_by) VALUES ($1,$2,1,'DRAFT','{}'::jsonb,now(),'migration-test')",
        ["version-" + randomUUID(), passportId],
      );
      await assert.rejects(
        () => pool.query("UPDATE property_passport_versions SET created_by='tampered' WHERE passport_id=$1", [passportId]),
        /append-only/i,
        "passport snapshots must reject UPDATE",
      );
      await pool.query(
        "INSERT INTO property_passport_subjects (passport_id,passport_version,subject_scope,subject_id,parent_scope,parent_subject_id,display_name) VALUES ($1,1,'COMPLEX','complex-1',NULL,NULL,'Migration test complex')",
        [passportId],
      );
      await assert.rejects(
        () => pool.query("DELETE FROM property_passport_subjects WHERE passport_id=$1", [passportId]),
        /append-only/i,
        "normalized passport projections must reject DELETE",
      );

      // Exercise the canonical passport store against real PostgreSQL with a
      // multi-phase Complex -> Building -> Lot graph and explicit finite applicability.
      const multiPhasePassportId = "multi-phase-passport-" + randomUUID();
      const passportCreatedAt = new Date().toISOString();
      const reviewedAt = passportCreatedAt;
      const complexId = "complex-" + randomUUID();
      const buildingOneId = "building-one-" + randomUUID();
      const buildingTwoId = "building-two-" + randomUUID();
      const lotOneId = randomUUID();
      const lotTwoId = randomUUID();
      const sourceId = "source-" + randomUUID();
      const inventorySourceId = "inventory-source-" + randomUUID();
      const facts = [
        {
          id: "fact-courtyard",
          factKey: "complex.courtyard",
          scope: "COMPLEX" as const,
          subjectId: complexId,
          rawValue: "Двор без машин",
          normalizedValue: "Двор без машин",
          sourceId,
          evidenceId: "evidence-courtyard",
          status: "VERIFIED" as const,
          extractionMethod: "MANUAL" as const,
          confidence: 1,
          observedAt: reviewedAt,
          reviewedBy: "manager-acceptance",
          reviewedAt,
        },
        {
          id: "fact-elevators",
          factKey: "building.elevators",
          scope: "BUILDING" as const,
          subjectId: buildingOneId,
          rawValue: "2",
          normalizedValue: 2,
          unit: "шт.",
          sourceId,
          evidenceId: "evidence-elevators",
          status: "VERIFIED" as const,
          extractionMethod: "MANUAL" as const,
          confidence: 1,
          observedAt: reviewedAt,
          reviewedBy: "manager-acceptance",
          reviewedAt,
        },
        {
          id: "fact-area",
          factKey: "lot.total_area",
          scope: "LOT" as const,
          subjectId: lotOneId,
          rawValue: "42,6 м²",
          normalizedValue: 42.6,
          unit: "m²",
          sourceId,
          evidenceId: "evidence-area",
          status: "VERIFIED" as const,
          extractionMethod: "MANUAL" as const,
          confidence: 1,
          observedAt: reviewedAt,
          reviewedBy: "manager-acceptance",
          reviewedAt,
        },
        {
          id: "fact-availability-lot-one",
          factKey: "lot.availability",
          scope: "LOT" as const,
          subjectId: lotOneId,
          rawValue: "В продаже",
          normalizedValue: "AVAILABLE",
          sourceId: inventorySourceId,
          evidenceId: "evidence-availability-lot-one",
          status: "VERIFIED" as const,
          extractionMethod: "MANUAL" as const,
          confidence: 1,
          observedAt: reviewedAt,
          reviewedBy: "manager-acceptance",
          reviewedAt,
          checkedAt: reviewedAt,
          checkedBy: "manager-acceptance",
          checkEvidenceId: "evidence-availability-check-lot-one",
        },
        {
          id: "fact-availability-lot-two",
          factKey: "lot.availability",
          scope: "LOT" as const,
          subjectId: lotTwoId,
          rawValue: "В продаже",
          normalizedValue: "AVAILABLE",
          sourceId: inventorySourceId,
          evidenceId: "evidence-availability-lot-two",
          status: "VERIFIED" as const,
          extractionMethod: "MANUAL" as const,
          confidence: 1,
          observedAt: reviewedAt,
          reviewedBy: "manager-acceptance",
          reviewedAt,
          checkedAt: reviewedAt,
          checkedBy: "manager-acceptance",
          checkEvidenceId: "evidence-availability-check-lot-two",
        },
      ];
      const applicability = [
        {
          id: "app-courtyard-buildings",
          factId: "fact-courtyard",
          targetScope: "BUILDING" as const,
          targetSubjectIds: [buildingOneId, buildingTwoId],
          evidenceId: "evidence-app-courtyard",
          rationale: "Синтетический проектный документ распространяет правило на оба корпуса.",
          reviewedBy: "manager-acceptance",
          reviewedAt,
        },
        {
          id: "app-courtyard-lot",
          factId: "fact-courtyard",
          targetScope: "LOT" as const,
          targetSubjectIds: [lotTwoId],
          evidenceId: "evidence-app-courtyard",
          rationale: "Синтетический документ подтверждает применимость к выбранной квартире корпуса 2.",
          reviewedBy: "manager-acceptance",
          reviewedAt,
        },
        {
          id: "app-elevators-lot",
          factId: "fact-elevators",
          targetScope: "LOT" as const,
          targetSubjectIds: [lotOneId],
          evidenceId: "evidence-app-elevators",
          rationale: "Синтетический документ связывает оборудование корпуса 1 с квартирой корпуса 1.",
          reviewedBy: "manager-acceptance",
          reviewedAt,
        },
      ];
      const evidence = [
        ["evidence-courtyard", "complex.courtyard"],
        ["evidence-elevators", "building.elevators"],
        ["evidence-area", "lot.total_area"],
        ["evidence-availability-lot-one", "lot/1-101/availability"],
        ["evidence-availability-check-lot-one", "lot/1-101/availability-recheck"],
        ["evidence-availability-lot-two", "lot/2-202/availability"],
        ["evidence-availability-check-lot-two", "lot/2-202/availability-recheck"],
        ["evidence-app-courtyard", "applicability/complex-courtyard"],
        ["evidence-app-elevators", "applicability/building-elevators"],
      ].map(([id, locator]) => ({
        id: id!,
        sourceId: id!.includes("availability") ? inventorySourceId : sourceId,
        locatorKind: "MANUAL_CONFIRMATION" as const,
        locator: locator!,
        excerpt: "Synthetic migration acceptance evidence.",
      }));
      const baseSnapshot = {
        schemaVersion: "1.1" as const,
        passportId: multiPhasePassportId,
        createdAt: passportCreatedAt,
        complex: { id: complexId, name: "Synthetic multi-phase complex", city: "Воронеж" },
        buildings: [
          { id: buildingOneId, complexId, name: "Корпус 1" },
          { id: buildingTwoId, complexId, name: "Корпус 2" },
        ],
        lots: [
          { id: lotOneId, buildingId: buildingOneId, unitReference: "1-101" },
          { id: lotTwoId, buildingId: buildingTwoId, unitReference: "2-202" },
        ],
        sources: [{
          id: sourceId,
          kind: "PROJECT_DOCUMENT" as const,
          authority: "OFFICIAL_PROJECT_DOCUMENT" as const,
          evidenceClass: "A" as const,
          title: "Synthetic project declaration",
          url: "https://developer.example.org/project/declaration",
          accessStatus: "ALLOWED" as const,
          registeredAt: passportCreatedAt,
        }, {
          id: inventorySourceId,
          kind: "AUTHORIZED_INVENTORY" as const,
          authority: "AUTHORIZED_INVENTORY" as const,
          evidenceClass: "A" as const,
          title: "Synthetic authorized inventory snapshot",
          url: "https://inventory.example.org/complex/availability",
          accessStatus: "ALLOWED" as const,
          registeredAt: passportCreatedAt,
        }],
        artifacts: [],
        evidence,
        facts,
        media: [],
      };
      const passportStore = new PostgresPropertyPassportStore(pool);
      const makePassportVersion = (number: number, relations: typeof applicability): PropertyPassportVersion => ({
        id: "multi-phase-version-" + number + "-" + randomUUID(),
        passportId: multiPhasePassportId,
        version: number,
        status: "DRAFT",
        snapshot: { ...baseSnapshot, applicability: relations },
        createdAt: new Date(Date.parse(passportCreatedAt) + number).toISOString(),
        createdBy: "manager-acceptance",
      });

      const firstPassportVersion = makePassportVersion(1, []);
      const secondPassportVersion = makePassportVersion(2, applicability);
      const thirdPassportVersion = makePassportVersion(3, applicability.slice(1));
      for (const passportVersion of [firstPassportVersion, secondPassportVersion, thirdPassportVersion]) {
        const saved = await passportStore.saveVersion({ version: passportVersion, rawArtifacts: [] });
        assert.equal(saved.validation.status, "VALID");
      }

      const passportHistory = await passportStore.listVersions(multiPhasePassportId);
      assert.deepEqual(passportHistory.map(item => item.version), [3, 2, 1],
        "all immutable passport versions must remain available after applicability revocation");
      const latestPassport = await passportStore.getLatestVersion(multiPhasePassportId);
      assert.equal(latestPassport?.version, 3);
      assert.equal(latestPassport?.snapshot.applicability?.length, 2);

      const stalePassportDraft: ContentVersion = {
        id: randomUUID(), propertyId, title: "Older passport draft",
        description: "Synthetic text generated from passport version 2",
        sellingPoints: [], claims: [],
        generator: {
          provider: "test", model: "fixture", promptVersion: "stale-passport-draft-v1",
          passportId: multiPhasePassportId, passportVersion: 2, selectedLotId: lotOneId,
        },
        complianceStatus: "REVIEW", createdAt: new Date().toISOString(),
      };
      const currentPassportDraft: ContentVersion = {
        ...stalePassportDraft,
        id: randomUUID(),
        title: "Current passport draft",
        generator: { ...stalePassportDraft.generator, passportVersion: 3 },
        createdAt: new Date().toISOString(),
      };
      await store.saveDraft(property, [stalePassportDraft, currentPassportDraft]);
      const passportBoundVersions = await store.listVersions(propertyId);
      assert.equal(passportBoundVersions.find(item => item.id === stalePassportDraft.id)?.passportSourceCurrent, false,
        "history may show that a draft uses an older passport snapshot");
      assert.equal(passportBoundVersions.find(item => item.id === currentPassportDraft.id)?.passportSourceCurrent, true,
        "history may identify drafts based on the latest passport snapshot without blocking export");

      const normalizedFacts = await passportStore.listNormalizedFacts(multiPhasePassportId, { limit: 20 });
      assert.equal(normalizedFacts.total, 5);
      assert.deepEqual(new Set(normalizedFacts.facts.map(item => item.scope)),
        new Set(["COMPLEX", "BUILDING", "LOT"]));
      assert.ok(normalizedFacts.facts.every(item => item.version === 3),
        "normalized read model must expose facts from the latest immutable version only");
      assert.equal(normalizedFacts.facts.find(item => item.factKey === "building.elevators")?.normalizedValue, 2,
        "JSONB must preserve numeric normalized values");
      const historicalNormalizedFacts = await passportStore.listNormalizedFacts(multiPhasePassportId, { version: 2, limit: 20 });
      assert.equal(historicalNormalizedFacts.total, 5);
      assert.ok(historicalNormalizedFacts.facts.every(item => item.version === 2),
        "an explicit historical query must read version 2 rather than silently returning the latest snapshot");

      const latestView = await pool.query<{ fact_id: string; passport_version: number }>(
        "SELECT fact_id, passport_version FROM property_passport_latest_facts WHERE passport_id=$1 ORDER BY fact_id",
        [multiPhasePassportId],
      );
      assert.equal(latestView.rowCount, 5);
      assert.ok(latestView.rows.every(row => Number(row.passport_version) === 3));

      const historicalApplicability = await pool.query<{ applicability_id: string; target_scope: string; target_subject_id: string }>(
        "SELECT applicability.applicability_id, applicability.target_scope, targets.target_subject_id " +
        "FROM property_passport_applicability AS applicability " +
        "JOIN property_passport_applicability_targets AS targets " +
        "USING (passport_id, passport_version, applicability_id) " +
        "WHERE applicability.passport_id=$1 AND applicability.passport_version=2 " +
        "ORDER BY applicability.applicability_id, targets.target_subject_id",
        [multiPhasePassportId],
      );
      assert.equal(historicalApplicability.rowCount, 4,
        "version 2 must preserve all explicit finite applicability targets");
      assert.deepEqual(
        historicalApplicability.rows.map(row => [row.applicability_id, row.target_scope, row.target_subject_id]),
        [
          ["app-courtyard-buildings", "BUILDING", buildingOneId],
          ["app-courtyard-buildings", "BUILDING", buildingTwoId],
          ["app-courtyard-lot", "LOT", lotTwoId],
          ["app-elevators-lot", "LOT", lotOneId],
        ].sort((a, b) => String(a[0]).localeCompare(String(b[0])) || String(a[2]).localeCompare(String(b[2]))),
      );
      const latestApplicability = await pool.query<{ applicability_id: string }>(
        "SELECT applicability_id FROM property_passport_applicability WHERE passport_id=$1 AND passport_version=3",
        [multiPhasePassportId],
      );
      assert.equal(latestApplicability.rowCount, 2,
        "revocation must remove a relation only from the new snapshot, not historical versions");

      const storedHistoricalSnapshot = await pool.query<{ snapshot: { applicability?: unknown[] } }>(
        "SELECT snapshot FROM property_passport_versions WHERE passport_id=$1 AND version=2",
        [multiPhasePassportId],
      );
      assert.equal(storedHistoricalSnapshot.rows[0]?.snapshot.applicability?.length, 3,
        "the historical JSON snapshot must retain the pre-revocation applicability set");

      const managerApproved = approvePropertyPassportVersion({
        current: latestPassport!,
        reviewerId: "manager-acceptance",
        approvedAt: new Date().toISOString(),
        createId: () => "manager-approved-" + randomUUID(),
      });
      assert.equal(managerApproved.validation.status, "VALID");
      const persistedApproval = await passportStore.saveVersion({
        version: managerApproved.version,
        rawArtifacts: [],
      });
      assert.equal(persistedApproval.validation.status, "VALID");
      const approvedReadBack = await passportStore.getLatestVersion(multiPhasePassportId);
      assert.equal(approvedReadBack?.version, 4);
      assert.equal(approvedReadBack?.status, "APPROVED");
      assert.equal(approvedReadBack?.approvedBy, "manager-acceptance");
      assert.ok(approvedReadBack?.approvedAt && Number.isFinite(Date.parse(approvedReadBack.approvedAt)), "the approved version must persist a valid approval timestamp");
      assert.deepEqual(approvedReadBack?.snapshot.applicability, latestPassport?.snapshot.applicability);
      const approvalHistory = await passportStore.listVersions(multiPhasePassportId);
      assert.deepEqual(approvalHistory.map((item) => [item.version, item.status]), [
        [4, "APPROVED"], [3, "DRAFT"], [2, "DRAFT"], [1, "DRAFT"],
      ], "manager approval must append a new immutable version without rewriting prior snapshots");

      // Exercise the real Content Studio HTTP routes against this same disposable
      // PostgreSQL database. This covers the server boundary, not only store methods.
      const port = await reserveLocalPort();
      const studio = spawn(process.execPath, ["--import", "tsx", "--import", "./tests/support/drop-postgres-commit-ack.mjs", "scripts/content-studio-server.ts"], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          DATABASE_URL: url,
          CONTENT_STUDIO_HOST: "127.0.0.1",
          CONTENT_STUDIO_ACCESS_PASSWORD: "",
          PORT: String(port),
          OPENAI_API_KEY: "",
          CONTENT_STUDIO_TEST_COPYWRITER_FIXTURE: "1",
          CONTENT_STUDIO_TEST_AVITO_MCP_FIXTURE: "1",
          CONTENT_STUDIO_TEST_DROP_COMMIT_ACK_AFTER_VERSION_INSERT: "2",
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      let studioOutput = "";
      studio.stdout?.setEncoding("utf8").on("data", (chunk: string) => { studioOutput += chunk; });
      studio.stderr?.setEncoding("utf8").on("data", (chunk: string) => { studioOutput += chunk; });
      const studioUrl = "http://127.0.0.1:" + port;
      try {
        let ready = false;
        for (let attempt = 0; attempt < 80; attempt++) {
          if (studio.exitCode !== null || studio.signalCode !== null) break;
          try {
            const health = await fetch(studioUrl + "/health");
            if (health.ok) { ready = true; break; }
          } catch { /* Wait for the local server to bind. */ }
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        assert.ok(ready, "Content Studio server did not start: " + studioOutput);

        // Smoke-test the actual operator page served by the live HTTP process before
        // exercising the same passport → generation → edit → export API lifecycle.
        const operatorPageResponse = await fetch(studioUrl + "/", { cache: "no-store" });
        assert.equal(operatorPageResponse.status, 200, "the operator workspace must be served by the running application");
        assert.match(operatorPageResponse.headers.get("content-type") || "", /text\/html/i);
        const operatorPage = await operatorPageResponse.text();
        for (const control of [
          'id="passport-open-id"',
          'id="passport-open"',
          'id="passport-copy-lot"',
          'id="passport-copy-stage"',
          'id="passport-copy-generate"',
          'id="passport-copy-results"',
          'id="passport-version-history"',
        ]) {
          assert.ok(operatorPage.includes(control), "the live operator page is missing " + control);
        }
        assert.match(operatorPage, /Создать основной черновик/);
        assert.match(operatorPage, /Поля доступны для копирования в Avito/);

        // Exercise the one-input passport intake route using a preloaded, bounded
        // response-cache fixture. This covers the actual HTTP route and PostgreSQL
        // persistence without making outbound requests or writing to production.
        const researchStore = new PostgresPropertyResearchStore(pool);
        const intakeSeedUrl = "https://developer.example.org/river-park";
        const intakeChildUrl = `${intakeSeedUrl}/hod-stroitelstva`;
        const intakeSeedHtml = `<!doctype html><html><head>
          <title>ЖК "Речной парк" – г. Воронеж, ул. Лесная, 12</title>
          <meta name="description" content="Жилой комплекс &quot;Речной парк&quot; – квартиры от застройщика. г. Воронеж, ул. Лесная, 12" />
        </head><body>
          <a href="/river-park/hod-stroitelstva">Ход строительства</a>
          <main><div>Жилой комплекс «Речной парк» расположен в Воронеже.</div></main>
        </body></html>`;
        const intakeChildHtml = `<!doctype html><html><head>
          <title>Ход строительства</title>
          <meta name="description" content="Актуальные фото и этапы строительства жилого комплекса." />
        </head><body><main><h1>Ход строительства</h1>
          <p>Выполняется благоустройство дворовой территории и внутренних проездов.</p>
        </main></body></html>`;
        for (const [url, html] of [[intakeSeedUrl, intakeSeedHtml], [intakeChildUrl, intakeChildHtml]] as const) {
          await researchStore.putResponse({
            url,
            statusCode: 200,
            contentType: "text/html",
            body: Buffer.from(html, "utf8"),
            fetchedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
          });
        }
        const intakeResponse = await fetch(studioUrl + "/api/property-passport/intake", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ seedUrl: intakeSeedUrl }),
        });
        assert.equal(intakeResponse.status, 201, "a single public URL with unambiguous structured identity must create a DRAFT passport");
        const intakeBody = await intakeResponse.json() as {
          runId: string;
          passportId: string;
          identity: { name: string; city: string };
          version: { id: string; version: number; status: string };
          passport: {
            complex: { id: string; name: string; city: string };
            sources: Array<{ id: string }>;
            facts: Array<{ status: string }>;
          };
          collection: { pages: Array<{ url: string }>; unassignedPages: unknown[] };
        };
        assert.ok(intakeBody.runId && intakeBody.passportId);
        assert.deepEqual(intakeBody.identity, { name: "ЖК Речной парк", city: "Воронеж", canonicalUrl: intakeSeedUrl });
        assert.equal(intakeBody.version.version, 1);
        assert.equal(intakeBody.version.status, "DRAFT");
        assert.equal(intakeBody.collection.pages.length, 2, "the cached seed and project subpage must both be collected");
        assert.equal(intakeBody.collection.pages[0]?.url, intakeSeedUrl);
        assert.equal(intakeBody.collection.pages[1]?.url, intakeChildUrl);
        assert.ok(intakeBody.passport.facts.length > 0, "structured seed fields must produce reviewable passport fact candidates");
        assert.ok(intakeBody.passport.facts.every(fact => fact.status === "CANDIDATE"),
          "automated intake must never promote extracted facts to VERIFIED");
        const persistedIntake = await passportStore.getLatestVersion(intakeBody.passportId);
        assert.equal(persistedIntake?.id, intakeBody.version.id, "the HTTP route must persist the immutable DRAFT snapshot");
        assert.equal(persistedIntake?.version, 1);
        const completedIntakeRun = await researchStore.loadRun(intakeBody.runId);
        assert.equal(completedIntakeRun?.status, "COMPLETED");
        assert.equal(completedIntakeRun?.fetchCount, 0, "a fresh cached response must avoid network fetches");
        assert.equal(completedIntakeRun?.cacheHitCount, 2, "both cached page responses must be recorded in the durable research run");

        // Simulate a process crash after the immutable passport version committed
        // but before the client received the successful HTTP response. Reclaim the
        // durable run and verify the retry restores the exact UI response contract.
        const committedCheckpoint = {
          phase: "PERSISTENCE_PENDING",
          seedUrl: intakeSeedUrl,
          finalUrl: intakeSeedUrl,
          passportId: intakeBody.passportId,
          complexId: intakeBody.passport.complex.id,
          sourceId: intakeBody.passport.sources[0]?.id,
          versionId: intakeBody.version.id,
          versionNumber: intakeBody.version.version,
          resolvedComplexName: intakeBody.identity.name,
          resolvedCity: intakeBody.identity.city,
        };
        await pool.query(
          "UPDATE property_research_runs SET status='FAILED', checkpoint=$2::jsonb, completed_at=NULL WHERE run_id=$1",
          [intakeBody.runId, JSON.stringify({ phase: "FAILED", lastSafeCheckpoint: committedCheckpoint })],
        );
        const recoveredIntakeResponse = await fetch(studioUrl + "/api/property-passport/intake", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ seedUrl: intakeSeedUrl }),
        });
        assert.equal(recoveredIntakeResponse.status, 200,
          "a retry after a committed-but-unacknowledged write must restore the passport workspace");
        const recoveredIntake = await recoveredIntakeResponse.json() as {
          runId: string;
          passportId: string;
          passport: { complex: { name: string; city: string }; facts: Array<{ status: string }> };
          version: { id: string; version: number; status: string };
          persistence: { versionId: string; version: number };
          identity: { name: string; city: string };
          recovered: boolean;
        };
        assert.equal(recoveredIntake.recovered, true);
        assert.equal(recoveredIntake.runId, intakeBody.runId);
        assert.equal(recoveredIntake.passportId, intakeBody.passportId);
        assert.equal(recoveredIntake.passport.complex.name, "ЖК Речной парк");
        assert.equal(recoveredIntake.passport.complex.city, "Воронеж");
        assert.equal(recoveredIntake.version.id, intakeBody.version.id);
        assert.equal(recoveredIntake.version.version, 1);
        assert.equal(recoveredIntake.version.status, "DRAFT");
        assert.equal(recoveredIntake.persistence.versionId, intakeBody.version.id);
        assert.equal(recoveredIntake.persistence.version, 1);
        assert.deepEqual(recoveredIntake.identity, { name: "ЖК Речной парк", city: "Воронеж" });
        assert.ok(recoveredIntake.passport.facts.length > 0);
        const versionsAfterRecovery = await passportStore.listVersions(intakeBody.passportId);
        assert.equal(versionsAfterRecovery.length, 1,
          "recovery must restore the existing immutable version without creating a duplicate");
        const recoveredRun = await researchStore.loadRun(intakeBody.runId);
        assert.equal(recoveredRun?.status, "COMPLETED");
        assert.equal(recoveredRun?.checkpoint.phase, "RECOVERED_AFTER_COMMIT");

        // Exercise the same HTTP intake path with schema.org Microdata rather than JSON-LD.
        const microdataSeedUrl = "https://developer.example.org/microdata-river";
        const microdataSeedHtml = `<!doctype html><html><body>
          <main itemscope itemtype="https://schema.org/ApartmentComplex">
            <h1 itemprop="name">ЖК Микроданные</h1>
            <div itemprop="address" itemscope itemtype="https://schema.org/PostalAddress">
              <span itemprop="addressLocality">Воронеж</span>
            </div>
            <p itemprop="description">Современный жилой комплекс с благоустроенной территорией и прогулочными аллеями.</p>
          </main>
        </body></html>`;
        await researchStore.putResponse({
          url: microdataSeedUrl,
          statusCode: 200,
          contentType: "text/html",
          body: Buffer.from(microdataSeedHtml, "utf8"),
          fetchedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        });
        const microdataIntakeResponse = await fetch(studioUrl + "/api/property-passport/intake", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ seedUrl: microdataSeedUrl }),
        });
        assert.equal(microdataIntakeResponse.status, 200,
          "the route must recover the saved passport when PostgreSQL commits but the COMMIT acknowledgement is lost");
        const microdataIntake = await microdataIntakeResponse.json() as {
          runId: string;
          passportId: string;
          recovered: boolean;
          identity: { name: string; city: string };
          version: { id: string; version: number; status: string };
          passport: {
            facts: Array<{ factKey: string; status: string }>;
            evidence: Array<{ locatorKind: string; locator: string; excerpt?: string }>;
          };
        };
        assert.equal(microdataIntake.recovered, true);
        assert.deepEqual(microdataIntake.identity, { name: "ЖК Микроданные", city: "Воронеж" });
        assert.equal(microdataIntake.version.version, 1);
        assert.equal(microdataIntake.version.status, "DRAFT");
        assert.ok(microdataIntake.passport.facts.some(fact => fact.factKey === "complex.name" && fact.status === "CANDIDATE"));
        assert.ok(microdataIntake.passport.facts.some(fact => fact.factKey === "complex.city" && fact.status === "CANDIDATE"));
        assert.ok(microdataIntake.passport.evidence.some(item =>
          item.locatorKind === "TEXT_EXCERPT" && item.excerpt?.includes("благоустроенной территорией")));
        assert.ok(studioOutput.includes("TEST_FAULT: PostgreSQL COMMIT succeeded but its acknowledgement was dropped."),
          "the test must prove that the database commit succeeded before the client acknowledgement was dropped");
        const persistedMicrodataIntake = await passportStore.getLatestVersion(microdataIntake.passportId);
        assert.ok(persistedMicrodataIntake, "Microdata intake must persist an immutable DRAFT passport version");
        assert.equal(persistedMicrodataIntake.id, microdataIntake.version.id);
        assert.ok(persistedMicrodataIntake.snapshot.facts.some(fact => fact.factKey === "complex.name"));
        const microdataRun = await researchStore.loadRun(microdataIntake.runId);
        assert.equal(microdataRun?.status, "COMPLETED");
        assert.equal(microdataRun?.checkpoint.phase, "RECOVERED_AFTER_COMMIT");
        const microdataVersions = await passportStore.listVersions(microdataIntake.passportId);
        assert.equal(microdataVersions.length, 1, "lost acknowledgement recovery must not duplicate the immutable passport version");

        const nameOnlyIntakeResponse = await fetch(studioUrl + "/api/property-passport/intake", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ seedUrl: "ЖК Речной парк, Воронеж" }),
        });
        assert.equal(nameOnlyIntakeResponse.status, 422);
        const nameOnlyIntake = await nameOnlyIntakeResponse.json() as { code: string; error: string };
        assert.equal(nameOnlyIntake.code, "NEEDS_SOURCE_URL");
        assert.match(nameOnlyIntake.error, /Поиск ЖК только по названию пока не подключён/);

        const ambiguousSeedUrl = "https://developer.example.org/ambiguous";
        await researchStore.putResponse({
          url: ambiguousSeedUrl,
          statusCode: 200,
          contentType: "text/html",
          body: Buffer.from('<html><head><title>ЖК Речной парк</title></head><body><p>Нет однозначной структурированной сущности.</p></body></html>', "utf8"),
          fetchedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        });
        const ambiguousIntakeResponse = await fetch(studioUrl + "/api/property-passport/intake", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ seedUrl: ambiguousSeedUrl }),
        });
        assert.equal(ambiguousIntakeResponse.status, 422, "ambiguous identity must fail closed instead of creating a guessed passport");
        const ambiguousIntake = await ambiguousIntakeResponse.json() as { code: string; runId: string };
        assert.equal(ambiguousIntake.code, "IDENTITY_NOT_RESOLVED");
        const ambiguousRun = await researchStore.loadRun(ambiguousIntake.runId);
        assert.equal(ambiguousRun?.status, "PAUSED");
        assert.equal(ambiguousRun?.checkpoint.phase, "IDENTITY_REVIEW_REQUIRED");

        // Exercise the real version-bound subject-addition route against PostgreSQL.
        // The fixture uses synthetic multi-building inventory and verifies immutable snapshots.
        const subjectWorkflowPassportId = "subject-workflow-" + randomUUID();
        const subjectWorkflowCreatedAt = new Date().toISOString();
        const subjectWorkflowInitial: PropertyPassportVersion = {
          id: "subject-workflow-version-1-" + randomUUID(),
          passportId: subjectWorkflowPassportId,
          version: 1,
          status: "DRAFT",
          snapshot: { ...baseSnapshot, passportId: subjectWorkflowPassportId },
          createdAt: subjectWorkflowCreatedAt,
          createdBy: "manager-acceptance",
        };
        const subjectWorkflowInitialSave = await passportStore.saveVersion({ version: subjectWorkflowInitial, rawArtifacts: [] });
        assert.equal(subjectWorkflowInitialSave.validation.status, "VALID");

        const addExistingBuildingLotResponse = await fetch(studioUrl + "/api/property-passport/" + subjectWorkflowPassportId + "/subjects", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ expectedVersion: 1, buildingId: buildingOneId, lotReference: "1-102" }),
        });
        assert.equal(addExistingBuildingLotResponse.status, 201,
          "adding an apartment to an existing building must persist through the real HTTP route");
        const addExistingBuildingLotBody = await addExistingBuildingLotResponse.json() as {
          version: { version: number }; passport: { lots: Array<{ id: string; buildingId: string; unitReference: string }> };
          buildingId: string; lotId: string | null;
        };
        assert.equal(addExistingBuildingLotBody.version.version, 2);
        assert.equal(addExistingBuildingLotBody.buildingId, buildingOneId);
        assert.ok(addExistingBuildingLotBody.lotId);
        assert.ok(addExistingBuildingLotBody.passport.lots.some(lot =>
          lot.id === addExistingBuildingLotBody.lotId && lot.buildingId === buildingOneId && lot.unitReference === "1-102"));

        const addNewBuildingResponse = await fetch(studioUrl + "/api/property-passport/" + subjectWorkflowPassportId + "/subjects", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ expectedVersion: 2, buildingName: "Корпус 3", lotReference: "3-301" }),
        });
        assert.equal(addNewBuildingResponse.status, 201,
          "adding a new building and its first apartment must persist as one version");
        const addNewBuildingBody = await addNewBuildingResponse.json() as {
          version: { version: number }; passport: { buildings: Array<{ id: string; name: string }>; lots: Array<{ id: string; buildingId: string; unitReference: string }> };
          buildingId: string; lotId: string | null;
        };
        assert.equal(addNewBuildingBody.version.version, 3);
        assert.ok(addNewBuildingBody.buildingId);
        assert.ok(addNewBuildingBody.lotId);
        assert.ok(addNewBuildingBody.passport.buildings.some(building =>
          building.id === addNewBuildingBody.buildingId && building.name === "Корпус 3"));
        assert.ok(addNewBuildingBody.passport.lots.some(lot =>
          lot.id === addNewBuildingBody.lotId && lot.buildingId === addNewBuildingBody.buildingId && lot.unitReference === "3-301"));

        const staleSubjectWriteResponse = await fetch(studioUrl + "/api/property-passport/" + subjectWorkflowPassportId + "/subjects", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ expectedVersion: 2, buildingId: buildingTwoId, lotReference: "2-203" }),
        });
        assert.equal(staleSubjectWriteResponse.status, 409,
          "a stale subject-addition request must not overwrite the latest passport snapshot");
        const staleSubjectWriteBody = await staleSubjectWriteResponse.json() as { latestVersion: number };
        assert.equal(staleSubjectWriteBody.latestVersion, 3);

        const subjectWorkflowHistory = await pool.query<{ version: number; snapshot: PropertyPassportVersion["snapshot"] }>(
          "SELECT version, snapshot FROM property_passport_versions WHERE passport_id=$1 ORDER BY version DESC",
          [subjectWorkflowPassportId],
        );
        assert.deepEqual(subjectWorkflowHistory.rows.map(item => Number(item.version)), [3, 2, 1],
          "each successful subject addition must append an immutable passport version");
        assert.equal(subjectWorkflowHistory.rows[2]?.snapshot.buildings.length, 2,
          "the original snapshot must remain unchanged after adding a new building");
        assert.equal(subjectWorkflowHistory.rows[2]?.snapshot.lots.length, 2,
          "the original apartment inventory must remain unchanged");
        assert.equal(subjectWorkflowHistory.rows[1]?.snapshot.buildings.length, 2);
        assert.equal(subjectWorkflowHistory.rows[1]?.snapshot.lots.length, 3,
          "the second snapshot must contain only the apartment added to the existing building");
        assert.equal(subjectWorkflowHistory.rows[0]?.snapshot.buildings.length, 3);
        assert.equal(subjectWorkflowHistory.rows[0]?.snapshot.lots.length, 4,
          "the latest snapshot must contain the new building and its first apartment");
        assert.equal((await passportStore.getLatestVersion(subjectWorkflowPassportId))?.version, 3);

        // Add a fresh, explicitly checked availability fact to a new immutable passport
        // version so the successful edit route exercises the real lot-readiness contract.
        const passportBeforeEdit = await passportStore.getLatestVersion(multiPhasePassportId);
        assert.equal(passportBeforeEdit?.version, 4);
        const availabilitySource = {
          id: "source-availability",
          kind: "AUTHORIZED_INVENTORY" as const,
          authority: "AUTHORIZED_INVENTORY" as const,
          evidenceClass: "A" as const,
          title: "Synthetic current inventory",
          url: "https://agency.example/inventory",
          accessStatus: "ALLOWED" as const,
          registeredAt: passportCreatedAt,
        };
        const availabilityEvidence = {
          id: "evidence-availability",
          sourceId: availabilitySource.id,
          locatorKind: "TEXT_EXCERPT" as const,
          locator: "inventory/lot-one/status",
          excerpt: "Lot 1-101 — в продаже.",
        };
        const availabilityFact = {
          id: "fact-availability-lot-one-edit",
          factKey: "lot.availability",
          scope: "LOT" as const,
          subjectId: lotOneId,
          rawValue: "В продаже",
          normalizedValue: "AVAILABLE",
          sourceId: availabilitySource.id,
          evidenceId: availabilityEvidence.id,
          status: "VERIFIED" as const,
          extractionMethod: "MANUAL" as const,
          confidence: 1,
          observedAt: reviewedAt,
          reviewedBy: "manager-acceptance",
          reviewedAt,
          checkedAt: reviewedAt,
          checkedBy: "manager-acceptance",
          checkEvidenceId: availabilityEvidence.id,
        };
        const versionFive: PropertyPassportVersion = {
          id: "multi-phase-version-5-" + randomUUID(),
          passportId: multiPhasePassportId,
          version: 5,
          status: "DRAFT",
          snapshot: {
            ...passportBeforeEdit!.snapshot,
            sources: [...passportBeforeEdit!.snapshot.sources, availabilitySource],
            evidence: [...passportBeforeEdit!.snapshot.evidence, availabilityEvidence],
            facts: [...passportBeforeEdit!.snapshot.facts, availabilityFact],
            media: [...passportBeforeEdit!.snapshot.media, {
              id: "unit-plan-lot-one",
              subjectScope: "LOT" as const,
              subjectId: lotOneId,
              kind: "UNIT_PLAN" as const,
              sourceId: availabilitySource.id,
              rightsStatus: "CONFIRMED" as const,
              rightsConfirmedBy: "manager-acceptance",
              rightsConfirmedAt: reviewedAt,
              displayLabel: "План квартиры 1-101",
            }],
          },
          createdAt: new Date(Date.parse(passportCreatedAt) + 5).toISOString(),
          createdBy: "manager-acceptance",
        };
        const savedVersionFive = await passportStore.saveVersion({ version: versionFive, rawArtifacts: [] });
        assert.equal(savedVersionFive.validation.status, "VALID", JSON.stringify(savedVersionFive.validation));
        const approvedVersionSix = approvePropertyPassportVersion({
          current: versionFive,
          reviewerId: "manager-acceptance",
          approvedAt: new Date().toISOString(),
          createId: () => "manager-approved-edit-" + randomUUID(),
        });
        const savedVersionSix = await passportStore.saveVersion({
          version: approvedVersionSix.version,
          rawArtifacts: [],
        });
        assert.equal(savedVersionSix.validation.status, "VALID");
        assert.equal((await passportStore.getLatestVersion(multiPhasePassportId))?.version, 6);

        // Successful HTTP edit/re-review against PostgreSQL: immutable source approval
        // remains attached to the original version and is never inherited by its successor.
        const deterministicModel: CopywriterModel = {
          async generate(input) {
            const usedFactKeys = Object.keys(input.allowedFacts).slice(0, 3);
            assert.ok(usedFactKeys.length > 0, "the selected lot must contribute verified facts to generation");
            return input.requiredAngles.map((angle) => ({
              angle,
              title: "Квартира в выбранном корпусе",
              description: "Объявление сформировано из подтверждённых фактов выбранной квартиры.",
              usedFactKeys,
            }));
          },
        };
        const generated = await generateNewBuildVariantsFromLatestPassport(
          passportStore,
          deterministicModel,
          { passportId: multiPhasePassportId, selectedLotId: lotOneId, constructionStage: "UNDER_CONSTRUCTION" },
        );

        // Exercise the real HTTP generation route with a deterministic test model:
        // no API key, paid inference, or alternate persistence path is involved.
        const httpGenerationResponse = await fetch(studioUrl + "/api/property-passport/draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passportId: multiPhasePassportId,
            expectedPassportVersion: 6,
            selectedLotId: lotOneId,
            constructionStage: "UNDER_CONSTRUCTION",
          }),
        });
        const httpGenerationFailureBody = await httpGenerationResponse.clone().text();
        assert.equal(httpGenerationResponse.status, 200,
          "the real passport generation route must work with the deterministic fixture model: " + httpGenerationFailureBody);
        const httpGenerationBody = await httpGenerationResponse.json() as {
          passportId: string; passportVersion: number; selectedLotId: string;
          constructionStage: string; saved: boolean; displayedCharacteristics: string[];
          variants: Array<{ id: string; angle: string; title: string; description: string }>;
        };
        assert.equal(httpGenerationBody.passportId, multiPhasePassportId);
        assert.equal(httpGenerationBody.passportVersion, 6);
        assert.equal(httpGenerationBody.selectedLotId, lotOneId);
        assert.equal(httpGenerationBody.constructionStage, "UNDER_CONSTRUCTION");
        assert.equal(httpGenerationBody.saved, true);
        assert.equal(httpGenerationBody.variants.length, 1,
          "the selected lot has no room-specific lifestyle feature or explicit investment buyer task");
        assert.deepEqual(httpGenerationBody.variants.map(variant => variant.angle), ["FACT_FIRST"]);
        assert.equal(httpGenerationBody.variants[0]?.angle, "FACT_FIRST");
        assert.ok(httpGenerationBody.displayedCharacteristics.length > 0,
          "the real generation route must return the selected lot's structured Avito characteristics");
        assert.ok(httpGenerationBody.displayedCharacteristics.every(value => typeof value === "string" && value.trim().length > 0),
          "each exported characteristic must be a non-empty display value");
        const httpPrimaryDraft = httpGenerationBody.variants[0]!;
        assert.ok(httpPrimaryDraft.id);
        const generatedHttpHistory = await fetch(studioUrl + "/api/objects/" + lotOneId + "/versions", { cache: "no-store" });
        assert.equal(generatedHttpHistory.status, 200);
        const generatedHttpHistoryBody = await generatedHttpHistory.json() as {
          versions: Array<{ id: string; title: string; description: string; generator?: Record<string, unknown> }>;
        };
        const persistedHttpPrimary = generatedHttpHistoryBody.versions.find(item => item.id === httpPrimaryDraft.id);
        assert.ok(persistedHttpPrimary, "HTTP-generated primary draft must persist in PostgreSQL history");
        assert.equal(persistedHttpPrimary?.title, httpPrimaryDraft.title);
        assert.equal(persistedHttpPrimary?.description, httpPrimaryDraft.description);
        assert.equal(persistedHttpPrimary?.generator?.passportId, multiPhasePassportId);
        assert.equal(persistedHttpPrimary?.generator?.selectedLotId, lotOneId);
        assert.equal(persistedHttpPrimary?.generator?.constructionStage, "UNDER_CONSTRUCTION");
        assert.deepEqual(persistedHttpPrimary?.generator?.displayedCharacteristics, httpGenerationBody.displayedCharacteristics,
          "the exact structured characteristics returned for export must persist with the generated content version");

        assert.equal(generated.status, "READY_TO_GENERATE", JSON.stringify(generated.issues));
        assert.equal(generated.variants.length, 1,
          "the selected lot has no room-specific lifestyle feature or explicit investment buyer task");
        assert.deepEqual(generated.variants.map(variant => variant.angle), ["FACT_FIRST"]);
        assert.equal(generated.variants[0]?.angle, "FACT_FIRST");
        assert.ok(generated.variants[0]?.content.claims.length,
          "the generated primary draft must retain claims grounded in passport facts");
        assert.ok(generated.variants[0]?.content.claims.every(claim =>
          claim.provenance.passportId === multiPhasePassportId &&
          claim.provenance.passportVersion === 6 &&
          !!claim.provenance.sourceRecordId &&
          !!claim.provenance.evidenceReference &&
          (claim.provenance.passportScope === "LOT"
            ? claim.provenance.passportSubjectId === lotOneId
            : !!claim.provenance.applicabilityRelationId)),
          "each generated claim must preserve its original passport scope and evidence, with explicit applicability for inherited facts");

        // Continue the same HTTP-generated primary draft through the edit route:
        // no synthetic replacement version or alternate persistence path is used.
        const approvedEditSourceId = httpPrimaryDraft.id;
        const persistedSourceBeforeEdit = (await store.listVersions(lotOneId))
          .find(item => item.id === approvedEditSourceId);
        assert.ok(persistedSourceBeforeEdit, "the HTTP-generated primary draft must be the edit source");
        const sourceDecision = await store.recordOperatorReview({
          contentVersionId: approvedEditSourceId,
          decision: "APPROVED",
          rationale: "Зафиксировано решение владельца для исходной версии.",
          reviewerLabel: "Synthetic HTTP owner",
        });
        assert.equal(sourceDecision.decision, "APPROVED");

        const successfulEditResponse = await fetch(studioUrl + "/api/property-passport/review-edit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passportId: multiPhasePassportId, passportVersion: 6, sourcePassportVersion: 6, selectedLotId: lotOneId,
            constructionStage: "UNDER_CONSTRUCTION", originalVersionId: approvedEditSourceId,
            angle: "FACT_FIRST", title: "Re-reviewed successor title",
            description: "Re-reviewed successor description based on the verified lot area.",
          }),
        });
        assert.equal(successfulEditResponse.status, 200,
          "a valid edit must save directly through the HTTP route");
        const successfulEditBody = await successfulEditResponse.json() as {
          saved: boolean; versionId: string; passportVersion: number;
        };
        assert.equal(successfulEditBody.saved, true);
        assert.notEqual(successfulEditBody.versionId, approvedEditSourceId);
        const editedLotHistory = await store.listVersions(lotOneId);
        const unchangedSource = editedLotHistory.find(item => item.id === approvedEditSourceId);
        const successor = editedLotHistory.find(item => item.id === successfulEditBody.versionId);
        assert.equal(unchangedSource?.title, httpPrimaryDraft.title);
        assert.equal(unchangedSource?.description, httpPrimaryDraft.description);
        assert.equal(unchangedSource?.operatorReview?.decision, "APPROVED");
        assert.ok(successor, "the edited successor must be persisted in version history");
        assert.equal(successor?.title, "Re-reviewed successor title");
        assert.equal(successor?.operatorReview, undefined,
          "a successor must never inherit the source manager decision");
        assert.equal(
          (successor?.generator as unknown as Record<string, unknown> | undefined)?.editedFromVersionId,
          approvedEditSourceId,
        );
        assert.equal(successor?.generator?.passportId, multiPhasePassportId);
        assert.equal(successor?.generator?.passportVersion, 6);
        assert.equal(successor?.generator?.selectedLotId, lotOneId);
        assert.equal(successor?.generator?.constructionStage, "UNDER_CONSTRUCTION");
        assert.deepEqual(successor?.generator?.displayedCharacteristics, httpGenerationBody.displayedCharacteristics,
          "editing the HTTP-generated primary draft must preserve its exact structured Avito characteristics");
        assert.equal(successor?.passportSourceCurrent, true);

        // The saved successor is exportable without an approval or review step.

        const reloadedStore = new PostgresContentStudioStore(pool);
        const reloadedHistory = await reloadedStore.listVersions(lotOneId);
        const reloadedSource = reloadedHistory.find(item => item.id === approvedEditSourceId);
        const reloadedSuccessor = reloadedHistory.find(item => item.id === successfulEditBody.versionId);
        assert.equal(reloadedSource?.operatorReview?.decision, "APPROVED",
          "the original approval must remain attached to the original source version");
        assert.equal(reloadedSuccessor?.operatorReview, undefined,
          "a successor does not inherit the source version's optional manager decision");
        assert.notEqual(reloadedSuccessor?.complianceStatus, "BLOCKED",
          "the absence of an optional buyer offer must not block the successor draft");
        assert.equal(reloadedSuccessor?.passportSourceCurrent, true);
        assert.equal(reloadedSuccessor?.generator?.passportId, multiPhasePassportId);
        assert.equal(reloadedSuccessor?.generator?.passportVersion, 6);
        assert.equal(reloadedSuccessor?.generator?.selectedLotId, lotOneId);
        assert.equal(reloadedSuccessor?.generator?.constructionStage, "UNDER_CONSTRUCTION");
        assert.equal(reloadedSuccessor?.generator?.newBuildAcceptance, undefined,
          "an old acceptance score must not be carried onto edited copy");

        const successorHistoryResponse = await fetch(studioUrl + "/api/objects/" + lotOneId + "/versions", { cache: "no-store" });
        assert.equal(successorHistoryResponse.status, 200);
        const successorHistoryBody = await successorHistoryResponse.json() as {
          versions: Array<{ id: string; operatorReview?: { decision: string } }>;
        };
        assert.equal(successorHistoryBody.versions.find(item => item.id === successfulEditBody.versionId)?.operatorReview, undefined,
          "the HTTP history must not expose an approval for a blocked successor");

        const staleEditResponse = await fetch(studioUrl + "/api/property-passport/review-edit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passportId: staleEditPassportId,
            passportVersion: 1,
            sourcePassportVersion: 1,
            selectedLotId: propertyId,
            constructionStage: "UNDER_CONSTRUCTION",
            originalVersionId: staleEditOriginalId,
            angle: "FACT_FIRST",
            title: "Edited against an older passport",
            description: "An older saved draft remains editable and gets its own immutable successor.",
          }),
        });
        assert.equal(staleEditResponse.status, 200,
          "an older passport snapshot must not block saving a new content version");
        const staleEditBody = await staleEditResponse.json() as { saved: boolean; versionId: string };
        assert.equal(staleEditBody.saved, true);
        const staleEditHistory = await store.listVersions(propertyId);
        const staleSuccessor = staleEditHistory.find(version => version.id === staleEditBody.versionId);
        assert.ok(staleSuccessor, "the older source draft must produce a persisted successor");
        assert.equal(staleSuccessor?.generator?.passportVersion, 1,
          "the successor must preserve the original passport snapshot rather than silently retargeting it");
        assert.equal(staleSuccessor?.generator?.editedFromVersionId, staleEditOriginalId);
        assert.equal(staleSuccessor?.complianceStatus, "REVIEW",
          "a saved edit is not presented as having passed a new automated review");

        const missingLineageId = randomUUID();
        const missingLineageVersion: ContentVersion = {
          id: missingLineageId,
          propertyId,
          title: "Legacy version without exact lot and stage lineage",
          description: "This legacy source must not be relabelled during edit.",
          sellingPoints: [],
          claims: [{ claim: "Area is 38.5 m²", provenance: claimProvenance }],
          generator: {
            provider: "test",
            model: "fixture",
            promptVersion: "legacy-lineage-v1",
            passportId: staleEditPassportId,
            passportVersion: 2,
            angle: "FACT_FIRST",
          },
          complianceStatus: "REVIEW",
          createdAt,
        };
        assert.equal(await store.saveDraft(property, [missingLineageVersion]), true);
        const missingLineageResponse = await fetch(studioUrl + "/api/property-passport/review-edit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passportId: staleEditPassportId,
            passportVersion: 2,
            sourcePassportVersion: 2,
            selectedLotId: propertyId,
            constructionStage: "UNDER_CONSTRUCTION",
            originalVersionId: missingLineageId,
            angle: "FACT_FIRST",
            title: "Relabelled legacy content",
            description: "A legacy version without a verified lot and stage must not be relabelled.",
          }),
        });
        assert.equal(missingLineageResponse.status, 409,
          "an edit must not fill missing source-lot or construction-stage lineage from request data");
        const missingLineageBody = await missingLineageResponse.json() as { status?: string };
        assert.equal(missingLineageBody.status, "CONTENT_SOURCE_LINEAGE_MISMATCH");
        const missingLineageHistory = await store.listVersions(propertyId);
        assert.equal(missingLineageHistory.filter(version =>
          (version.generator as unknown as Record<string, unknown> | undefined)?.editedFromVersionId === missingLineageId,
        ).length, 0, "a legacy source without exact lineage must not create an edited successor");

        const objectsResponse = await fetch(studioUrl + "/api/objects");
        assert.equal(objectsResponse.status, 200);
        const objectsBody = await objectsResponse.json() as { objects: Array<{ id: string }> };
        assert.ok(objectsBody.objects.some(item => item.id === propertyId),
          "HTTP object list must include the saved synthetic property");

        const objectResponse = await fetch(studioUrl + "/api/objects/" + propertyId);
        assert.equal(objectResponse.status, 200);
        const objectBody = await objectResponse.json() as { object: { id: string; area: number } };
        assert.equal(objectBody.object.id, propertyId);
        assert.equal(objectBody.object.area, 38.5);

        const versionsResponse = await fetch(studioUrl + "/api/objects/" + propertyId + "/versions");
        assert.equal(versionsResponse.status, 200);
        const versionsBody = await versionsResponse.json() as { versions: Array<{ id: string; complianceStatus: string }> };

        assert.ok(versionsBody.versions.some(version => version.id === editedId),
          "HTTP history must include the persisted edited version");

        const operatorReviewResponse = await fetch(studioUrl + "/api/versions/" + approvalVersion.id + "/operator-review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision: "APPROVED",
            rationale: "Менеджер проверил факты и подтвердил пригодность текста.",
            reviewerLabel: "Synthetic HTTP manager",
          }),
        });
        assert.equal(operatorReviewResponse.status, 201);
        const operatorReviewBody = await operatorReviewResponse.json() as { saved: boolean; operatorReview: { decision: string } };
        assert.equal(operatorReviewBody.saved, true);
        assert.equal(operatorReviewBody.operatorReview.decision, "APPROVED");

        const operatorHistoryResponse = await fetch(studioUrl + "/api/objects/" + propertyId + "/versions");
        const operatorHistory = await operatorHistoryResponse.json() as { versions: Array<{ id: string; operatorReview?: { decision: string } }> };
        assert.equal(operatorHistory.versions.find(version => version.id === approvalVersion.id)?.operatorReview?.decision, "APPROVED");

        const feedbackResponse = await fetch(studioUrl + "/api/versions/" + selectedId + "/critic-feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            issueCode: "angle_buyer_goal_supports_investment_angle",
            route: "BUYER_STRATEGY",
            severity: "REVIEW",
            excerpt: "Это инвестиция",
            reason: "Угол не совпадает с задачей покупателя.",
            suggestedAction: "Верните аргументацию к Buyer Brief.",
            decision: "REJECTED",
            rationale: "Покупатель ищет первое жильё для себя.",
            reviewerLabel: "Synthetic HTTP operator",
          }),
        });
        assert.equal(feedbackResponse.status, 201);
        const feedbackBody = await feedbackResponse.json() as { saved: boolean; feedback: { id: string; decision: string; route: string } };
        assert.equal(feedbackBody.saved, true);
        assert.equal(feedbackBody.feedback.decision, "REJECTED");
        assert.equal(feedbackBody.feedback.route, "BUYER_STRATEGY");
        const feedbackHistoryResponse = await fetch(studioUrl + "/api/versions/" + selectedId + "/critic-feedback");
        assert.equal(feedbackHistoryResponse.status, 200);
        const feedbackHistory = await feedbackHistoryResponse.json() as { feedback: Array<{ decision: string }> };



        assert.equal(feedbackHistory.feedback.length, 2, "store and HTTP feedback events must both be retained");
        const insufficientPatternsResponse = await fetch(studioUrl + "/api/critic-feedback/patterns");
        const insufficientPatterns = await insufficientPatternsResponse.json() as { patterns: unknown[] };
        assert.equal(insufficientPatterns.patterns.length, 0, "two decisions on one version must not be surfaced as a repeated pattern");
        const secondVersionFeedbackResponse = await fetch(studioUrl + "/api/versions/" + editedId + "/critic-feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            issueCode: "angle_buyer_goal_supports_investment_angle",
            route: "BUYER_STRATEGY",
            severity: "REVIEW",
            reason: "Инвестиционный угол расходится с задачей покупателя.",
            suggestedAction: "Верните аргументацию к Buyer Brief.",
            decision: "ACCEPTED",
            rationale: "Согласен: у покупателя сценарий первого жилья.",
            reviewerLabel: "Synthetic second operator",
          }),
        });
        assert.equal(secondVersionFeedbackResponse.status, 201);
        const patternsResponse = await fetch(studioUrl + "/api/critic-feedback/patterns");
        assert.equal(patternsResponse.status, 200);
        const patternsBody = await patternsResponse.json() as { patterns: Array<{ issueCode: string; totalCount: number; distinctContentVersions: number; patternStatus: string }> };
        const repeatedPattern = patternsBody.patterns.find(item => item.issueCode === "angle_buyer_goal_supports_investment_angle");
        assert.ok(repeatedPattern, "repeated feedback across content versions must surface for human review");
        assert.equal(repeatedPattern.totalCount, 3);
        assert.equal(repeatedPattern.distinctContentVersions, 2);
        assert.equal(repeatedPattern.patternStatus, "REJECTED_PATTERN_CANDIDATE");
        await assert.rejects(
          () => pool.query("UPDATE content_critic_feedback SET rationale='tampered rationale' WHERE id=$1", [feedbackBody.feedback.id]),
          /append-only/i,
          "critic feedback decisions must reject UPDATE",
        );
        await assert.rejects(
          () => pool.query("DELETE FROM content_critic_feedback WHERE id=$1", [feedbackBody.feedback.id]),
          /append-only/i,
          "critic feedback decisions must reject DELETE",
        );
        await assert.rejects(
          () => pool.query("UPDATE content_operator_reviews SET rationale='tampered' WHERE content_version_id=$1", [approvalVersion.id]),
          /append-only/i,
          "operator review decisions must reject UPDATE",
        );
        await assert.rejects(
          () => pool.query("DELETE FROM content_operator_reviews WHERE content_version_id=$1", [approvalVersion.id]),
          /append-only/i,
          "operator review decisions must reject DELETE",
        );

        const editResponse = await fetch(studioUrl + "/api/versions/" + editedId, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "HTTP edited synthetic title", description: "HTTP edited synthetic description" }),
        });
        assert.equal(editResponse.status, 200);
        const editBody = await editResponse.json() as { saved: boolean; versionId: string; complianceStatus: string; historyPreserved: boolean };
        assert.equal(editBody.saved, true);
        assert.equal(editBody.complianceStatus, "REVIEW");
        assert.equal(editBody.historyPreserved, true);

        const selectResponse = await fetch(studioUrl + "/api/objects/" + propertyId + "/versions/" + editBody.versionId + "/select", {
          method: "POST",
        });
        assert.equal(selectResponse.status, 200);
        const selectedHistoryResponse = await fetch(studioUrl + "/api/objects/" + propertyId + "/versions");
        const selectedHistory = await selectedHistoryResponse.json() as { versions: Array<{ id: string; selected?: boolean }> };
        assert.equal(selectedHistory.versions.find(version => version.id === editBody.versionId)?.selected, true);
        assert.ok(selectedHistory.versions.some(version => version.id === selectedId),
          "HTTP edit must preserve earlier versions");
        // The owner can attach an optional presentation to a DRAFT passport and
        // generate from that exact version without a separate approval or SLA step.
        const latestBeforeOffer = await passportStore.getLatestVersion(multiPhasePassportId);
        assert.equal(latestBeforeOffer?.version, 6);
        const offerSource = {
          id: "source-owner-presentation",
          kind: "OPERATOR" as const,
          authority: "OPERATOR_CONFIRMATION" as const,
          evidenceClass: "C" as const,
          title: "Owner-selected ЖК presentation",
          accessStatus: "ALLOWED" as const,
          registeredAt: new Date().toISOString(),
        };
        const offerArtifact = {
          id: "artifact-owner-presentation",
          sourceId: offerSource.id,
          storageRef: "artifact:owner-presentation",
          mediaType: "application/pdf",
          sha256: "b".repeat(64),
          byteSize: 4096,
          capturedAt: new Date().toISOString(),
        };
        const versionSeven: PropertyPassportVersion = {
          id: "multi-phase-version-7-" + randomUUID(),
          passportId: multiPhasePassportId,
          version: 7,
          status: "DRAFT",
          snapshot: {
            ...latestBeforeOffer!.snapshot,
            sources: [...latestBeforeOffer!.snapshot.sources, offerSource],
            artifacts: [...latestBeforeOffer!.snapshot.artifacts, offerArtifact],
          },
          createdAt: new Date().toISOString(),
          createdBy: "owner",
        };
        const savedVersionSeven = await passportStore.saveVersion({ version: versionSeven, rawArtifacts: [] });
        assert.notEqual(savedVersionSeven.validation.status, "BLOCKED");
        const offerAttachResponse = await fetch(studioUrl + "/api/property-passport/" + multiPhasePassportId + "/lead-magnet", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expectedVersion: 7,
            artifactId: offerArtifact.id,
            subjectScope: "COMPLEX",
            subjectId: latestBeforeOffer!.snapshot.complex.id,
            kind: "PRESENTATION",
            title: "Подробная презентация ЖК",
            deliverableSummary: "Планировки, инфраструктура и условия покупки",
          }),
        });
        assert.equal(offerAttachResponse.status, 201,
          "attaching a presentation must not require separate rights, approval or SLA confirmations");
        const offerAttachBody = await offerAttachResponse.json() as {
          version: { id: string; version: number; status: string };
          note: string;
        };
        assert.equal(offerAttachBody.version.version, 8);
        assert.equal(offerAttachBody.version.status, "DRAFT");
        assert.match(offerAttachBody.note, /отдельное утверждение не требуется/i);
        const offerPassport = await passportStore.getLatestVersion(multiPhasePassportId);
        assert.equal(offerPassport?.version, 8);
        assert.equal(offerPassport?.status, "DRAFT");

        const generatedWithOfferResponse = await fetch(studioUrl + "/api/property-passport/draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passportId: multiPhasePassportId,
            expectedPassportVersion: 8,
            selectedLotId: lotOneId,
            constructionStage: "UNDER_CONSTRUCTION",
          }),
        });
        assert.equal(generatedWithOfferResponse.status, 200,
          "a DRAFT passport with an owner-attached presentation must generate without approval");
        const generatedWithOfferBody = await generatedWithOfferResponse.json() as {
          passportVersion: number;
          saved: boolean;
          displayedCharacteristics: string[];
          variants: Array<{ id: string }>;
        };
        assert.equal(generatedWithOfferBody.passportVersion, 8);
        assert.equal(generatedWithOfferBody.saved, true);
        const offerHistoryResponse = await fetch(studioUrl + "/api/objects/" + lotOneId + "/versions", { cache: "no-store" });
        assert.equal(offerHistoryResponse.status, 200);
        const offerHistoryBody = await offerHistoryResponse.json() as {
          versions: Array<{ id: string; generator?: Record<string, unknown> }>;
        };
        const persistedOfferDraft = offerHistoryBody.versions.find(item => item.id === generatedWithOfferBody.variants[0]?.id);
        assert.ok(persistedOfferDraft, "the draft generated with a presentation must persist");
        const offerAttestations = persistedOfferDraft?.generator?.leadMagnetAttestations as Array<{
          kind?: string;
          title?: string;
          deliverableSummary?: string;
          deliverySla?: string;
          operationalEvidence?: {
            passportVersionId?: string;
            passportVersion?: number;
            passportArtifactId?: string;
            approvedBy?: string;
            ownerId?: string;
          };
        }> | undefined;
        assert.equal(offerAttestations?.length, 1);
        assert.equal(offerAttestations?.[0]?.kind, "PRESENTATION");
        assert.equal(offerAttestations?.[0]?.title, "Подробная презентация ЖК");
        assert.equal(offerAttestations?.[0]?.deliverableSummary, "Планировки, инфраструктура и условия покупки");
        assert.equal(offerAttestations?.[0]?.deliverySla, undefined, "a delivery SLA is not required");
        assert.equal(offerAttestations?.[0]?.operationalEvidence?.passportVersionId, offerAttachBody.version.id);
        assert.equal(offerAttestations?.[0]?.operationalEvidence?.passportVersion, 8);
        assert.equal(offerAttestations?.[0]?.operationalEvidence?.passportArtifactId, offerArtifact.id);
        assert.equal(offerAttestations?.[0]?.operationalEvidence?.approvedBy, undefined);
        assert.equal(offerAttestations?.[0]?.operationalEvidence?.ownerId, undefined);

        // Continue the same presentation-backed version through the real immutable
        // edit route. The successor must retain the exact offer attestation and
        // version-scoped Avito characteristics without inheriting a review decision.
        const offerPrimaryId = generatedWithOfferBody.variants[0]!.id;
        const offerEditResponse = await fetch(studioUrl + "/api/property-passport/review-edit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passportId: multiPhasePassportId,
            passportVersion: 8,
            sourcePassportVersion: 8,
            selectedLotId: lotOneId,
            constructionStage: "UNDER_CONSTRUCTION",
            originalVersionId: offerPrimaryId,
            angle: "FACT_FIRST",
            title: "Сохранённая версия с презентацией",
            description: "Отредактированное объявление. Подробная презентация ЖК содержит планировки, инфраструктуру и условия покупки.",
          }),
        });
        assert.equal(offerEditResponse.status, 200,
          "a presentation-backed draft must remain directly editable and exportable");
        const offerEditBody = await offerEditResponse.json() as {
          saved: boolean;
          versionId: string;
          passportVersion: number;
        };
        assert.equal(offerEditBody.saved, true);
        assert.equal(offerEditBody.passportVersion, 8);
        assert.notEqual(offerEditBody.versionId, offerPrimaryId);

        const offerHistoryAfterEditResponse = await fetch(studioUrl + "/api/objects/" + lotOneId + "/versions", {
          cache: "no-store",
        });
        assert.equal(offerHistoryAfterEditResponse.status, 200);
        const offerHistoryAfterEdit = await offerHistoryAfterEditResponse.json() as {
          versions: Array<{
            id: string;
            title: string;
            description: string;
            generator?: Record<string, unknown>;
          }>;
        };
        const offerOriginalVersion = offerHistoryAfterEdit.versions.find(item => item.id === offerPrimaryId);
        const offerSuccessorVersion = offerHistoryAfterEdit.versions.find(item => item.id === offerEditBody.versionId);
        assert.ok(offerOriginalVersion, "the presentation-backed source version must remain in history");
        assert.ok(offerSuccessorVersion, "the presentation-backed edit must create a persisted successor");
        assert.equal(offerOriginalVersion?.title, "Квартира в выбранном корпусе");
        assert.equal(offerSuccessorVersion?.title, "Сохранённая версия с презентацией");
        assert.equal(offerSuccessorVersion?.description,
          "Отредактированное объявление. Подробная презентация ЖК содержит планировки, инфраструктуру и условия покупки.");
        assert.equal(offerSuccessorVersion?.generator?.passportId, multiPhasePassportId);
        assert.equal(offerSuccessorVersion?.generator?.passportVersion, 8);
        assert.equal(offerSuccessorVersion?.generator?.selectedLotId, lotOneId);
        assert.equal(offerSuccessorVersion?.generator?.constructionStage, "UNDER_CONSTRUCTION");
        assert.deepEqual(offerSuccessorVersion?.generator?.displayedCharacteristics,
          generatedWithOfferBody.displayedCharacteristics,
          "the edited successor must preserve the exact structured characteristics for Avito export");
        assert.deepEqual(offerSuccessorVersion?.generator?.leadMagnetAttestations,
          offerOriginalVersion?.generator?.leadMagnetAttestations,
          "the edited successor must preserve the exact presentation attestation from its source version");
        assert.equal(offerSuccessorVersion?.generator?.editedFromVersionId, offerPrimaryId);
        assert.equal(offerSuccessorVersion?.generator?.newBuildAcceptance, undefined,
          "editing must not carry stale automated diagnostics onto the successor");

        // Exercise the durable batch HTTP path against the same persisted passport.
        // Duplicate input is reported but must not generate a second draft; every lot
        // must use only its own facts plus explicitly applicable parent-scope facts.
        const passportBeforeBatch = await passportStore.getLatestVersion(multiPhasePassportId);
        assert.equal(passportBeforeBatch?.version, 8);
        const lotTwoAreaEvidence = {
          id: "evidence-area-lot-two",
          sourceId,
          locatorKind: "MANUAL_CONFIRMATION" as const,
          locator: "lot/2-202/area",
          excerpt: "Квартира 2-202 — площадь 43,1 м².",
        };
        const lotTwoAreaFact = {
          id: "fact-area-lot-two",
          factKey: "lot.total_area",
          scope: "LOT" as const,
          subjectId: lotTwoId,
          rawValue: "43,1 м²",
          normalizedValue: 43.1,
          unit: "m²",
          sourceId,
          evidenceId: lotTwoAreaEvidence.id,
          status: "VERIFIED" as const,
          extractionMethod: "MANUAL" as const,
          confidence: 1,
          observedAt: reviewedAt,
          reviewedBy: "manager-acceptance",
          reviewedAt,
        };
        const batchAvailabilityCheckedAt = new Date().toISOString();
        const batchAvailabilityEvidence = [lotOneId, lotTwoId].map((lotId, index) => ({
          id: "evidence-batch-availability-" + (index + 1),
          sourceId: "source-availability",
          locatorKind: "TEXT_EXCERPT" as const,
          locator: `inventory/${lotId}/availability`,
          excerpt: `Synthetic inventory recheck for ${lotId}: available.`,
        }));
        const batchAvailabilityFacts = [lotOneId, lotTwoId].map((lotId, index) => ({
          id: "fact-batch-availability-" + (index + 1),
          factKey: "lot.availability",
          scope: "LOT" as const,
          subjectId: lotId,
          rawValue: "В продаже",
          normalizedValue: "AVAILABLE",
          sourceId: "source-availability",
          evidenceId: batchAvailabilityEvidence[index]!.id,
          status: "VERIFIED" as const,
          extractionMethod: "MANUAL" as const,
          confidence: 1,
          observedAt: batchAvailabilityCheckedAt,
          reviewedBy: "manager-acceptance",
          reviewedAt: batchAvailabilityCheckedAt,
          checkedAt: batchAvailabilityCheckedAt,
          checkedBy: "manager-acceptance",
          checkEvidenceId: batchAvailabilityEvidence[index]!.id,
        }));
        const batchPassportVersion: PropertyPassportVersion = {
          id: "multi-phase-version-9-" + randomUUID(),
          passportId: multiPhasePassportId,
          version: 9,
          status: "DRAFT",
          snapshot: {
            ...passportBeforeBatch!.snapshot,
            evidence: [
              ...passportBeforeBatch!.snapshot.evidence,
              lotTwoAreaEvidence,
              ...batchAvailabilityEvidence,
            ],
            facts: [
              ...passportBeforeBatch!.snapshot.facts.filter(fact =>
                !(fact.factKey === "lot.availability" && (fact.subjectId === lotOneId || fact.subjectId === lotTwoId))),
              lotTwoAreaFact,
              ...batchAvailabilityFacts,
            ],
          },
          createdAt: new Date().toISOString(),
          createdBy: "manager-acceptance",
        };
        const savedBatchPassport = await passportStore.saveVersion({
          version: batchPassportVersion,
          rawArtifacts: [],
        });
        assert.equal(savedBatchPassport.validation.status, "VALID",
          "the second lot's own area fact must be persisted as a valid immutable passport version");
        const draftBatchResponse = await fetch(studioUrl + "/api/property-passport/batch-draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passportId: multiPhasePassportId,
            expectedPassportVersion: 9,
            selectedLotIds: [lotOneId, lotTwoId],
            constructionStage: "UNDER_CONSTRUCTION",
          }),
        });
        assert.equal(draftBatchResponse.status, 409,
          "the durable HTTP batch route must reject a valid but unapproved DRAFT passport");
        const draftBatchError = await draftBatchResponse.json() as { status?: string };
        assert.equal(draftBatchError.status, "PASSPORT_NOT_APPROVED");

        const approvedBatchPassport = approvePropertyPassportVersion({
          current: batchPassportVersion,
          reviewerId: "manager-acceptance",
          approvedAt: new Date().toISOString(),
          createId: () => "multi-phase-batch-approved-" + randomUUID(),
        });
        const persistedApprovedBatchPassport = await passportStore.saveVersion({
          version: approvedBatchPassport.version,
          rawArtifacts: [],
        });
        assert.equal(persistedApprovedBatchPassport.validation.status, "VALID");
 
        // Re-review one manually edited listing through the real HTTP route. The
        // approved version 10 retains the owner-selected presentation from version 8.
        const reReviewDraftResponse = await fetch(studioUrl + "/api/property-passport/draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passportId: multiPhasePassportId,
            expectedPassportVersion: 10,
            selectedLotId: lotOneId,
            constructionStage: "UNDER_CONSTRUCTION",
          }),
        });
        assert.equal(reReviewDraftResponse.status, 200,
          "an approved passport with the owner-selected presentation must generate a draft for re-review");
        const reReviewDraftBody = await reReviewDraftResponse.json() as {
          variants: Array<{ id: string; angle: string }>;
        };
        const reReviewSource = reReviewDraftBody.variants[0];
        assert.ok(reReviewSource, "the approved passport must produce a source listing");
        assert.ok(["FACT_FIRST", "LIFESTYLE", "INVESTMENT"].includes(reReviewSource.angle));

        const reReviewEditedDescription =
          "Квартира по утверждённому паспорту. Напишите в чат, чтобы получить материал «Подробная презентация ЖК» — планировки, инфраструктура и условия покупки.";
        const reReviewEditResponse = await fetch(studioUrl + "/api/property-passport/review-edit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passportId: multiPhasePassportId,
            passportVersion: 10,
            sourcePassportVersion: 10,
            selectedLotId: lotOneId,
            constructionStage: "UNDER_CONSTRUCTION",
            originalVersionId: reReviewSource.id,
            angle: reReviewSource.angle,
            title: "Квартира — сохранённая редакция для повторной проверки",
            description: reReviewEditedDescription,
          }),
        });
        assert.equal(reReviewEditResponse.status, 200,
          "the source listing must save as a new immutable edited version");
        const reReviewEditBody = await reReviewEditResponse.json() as {
          saved: boolean;
          versionId: string;
        };
        assert.equal(reReviewEditBody.saved, true);
        assert.notEqual(reReviewEditBody.versionId, reReviewSource.id);

        const reReviewResponse = await fetch(studioUrl + "/api/property-passport/review-version", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passportId: multiPhasePassportId,
            passportVersion: 10,
            selectedLotId: lotOneId,
            constructionStage: "UNDER_CONSTRUCTION",
            versionId: reReviewEditBody.versionId,
            angle: reReviewSource.angle,
          }),
        });
        assert.equal(reReviewResponse.status, 200,
          "the saved edit must be re-reviewed against its exact approved passport version");
        const reReviewBody = await reReviewResponse.json() as {
          reviewed: boolean;
          versionId: string;
          newBuildAcceptance?: {
            checks: Array<{ id: string; passed: boolean; evidence: string[] }>;
          };
        };
        assert.equal(reReviewBody.reviewed, true);
        assert.equal(reReviewBody.versionId, reReviewEditBody.versionId);
        const selectedOfferNameCheck = reReviewBody.newBuildAcceptance?.checks.find(
          check => check.id === "L1_READY_LEAD_MAGNET",
        );
        assert.equal(selectedOfferNameCheck?.passed, true,
          "re-review must reconstruct the owner-selected presentation from the passport and find its exact name in the edited CTA");
        assert.ok(selectedOfferNameCheck?.evidence.includes("owner_selected_offer_named_in_final_cta:PRESENTATION"));
        const selectedOfferValueCheck = reReviewBody.newBuildAcceptance?.checks.find(
          check => check.id === "L2_VALUE_AND_SLA",
        );
        assert.equal(selectedOfferValueCheck?.passed, true,
          "re-review must verify the configured buyer deliverable in the edited CTA");
        assert.ok(selectedOfferValueCheck?.evidence.includes("owner_selected_offer:Подробная презентация ЖК"));
        assert.ok(selectedOfferValueCheck?.evidence.includes("configured_buyer_deliverable_in_final_cta"));

        const reReviewedHistory = await store.listVersions(lotOneId);
        const persistedReReviewedEdit = reReviewedHistory.find(item => item.id === reReviewEditBody.versionId);
        assert.equal(persistedReReviewedEdit?.title, "Квартира — сохранённая редакция для повторной проверки");
        assert.equal(persistedReReviewedEdit?.description, reReviewEditedDescription,
          "re-review must not regenerate or mutate the owner's edited text");
        assert.equal(
          (persistedReReviewedEdit?.generator?.automatedReview as { verdict?: string } | undefined)?.verdict !== undefined,
          true,
          "the review result must persist on the exact edited version",
        );


        const batchStartResponse = await fetch(studioUrl + "/api/property-passport/batch-draft", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passportId: multiPhasePassportId,
            expectedPassportVersion: 10,
            selectedLotIds: [lotOneId, lotTwoId, lotOneId],
            constructionStage: "UNDER_CONSTRUCTION",
            buyerBrief: { primaryGoal: "Сопоставить подтверждённые характеристики каждой квартиры." },
          }),
        });
        assert.equal(batchStartResponse.status, 202,
          "the authenticated batch route must accept a valid passport snapshot and selected lot IDs");
        const batchStart = await batchStartResponse.json() as {
          batchId: string; status: string; requestedCount: number; uniqueCount: number;
        };
        assert.ok(batchStart.batchId);
        assert.equal(batchStart.status, "RUNNING");
        assert.equal(batchStart.requestedCount, 3);
        assert.equal(batchStart.uniqueCount, 2,
          "duplicate inventory IDs remain visible in requested count but are generated only once");

        let batchStatusBody: {
          status: string;
          passportVersion: number;
          requestedCount: number;
          uniqueCount: number;
          counts: { PENDING: number; RUNNING: number; GENERATED: number; BLOCKED: number; FAILED: number };
        } | undefined;
        for (let attempt = 0; attempt < 120; attempt++) {
          const statusResponse = await fetch(studioUrl + "/api/property-passport/batch-draft/" + batchStart.batchId, {
            cache: "no-store",
          });
          assert.equal(statusResponse.status, 200);
          batchStatusBody = await statusResponse.json() as NonNullable<typeof batchStatusBody>;
          if (batchStatusBody.counts.PENDING === 0 && batchStatusBody.counts.RUNNING === 0) break;
          await new Promise(resolve => setTimeout(resolve, 50));
        }
        assert.ok(batchStatusBody, "the batch worker must produce a persisted status");
        assert.equal(batchStatusBody.passportVersion, 10,
          "the batch must remain pinned to the exact immutable passport version");
        assert.equal(batchStatusBody.requestedCount, 3);
        assert.equal(batchStatusBody.uniqueCount, 2);
        assert.equal(batchStatusBody.counts.GENERATED, 2, JSON.stringify(batchStatusBody));
        assert.equal(batchStatusBody.counts.BLOCKED, 0);
        assert.equal(batchStatusBody.counts.FAILED, 0);
        assert.equal(batchStatusBody.counts.PENDING, 0);
        assert.equal(batchStatusBody.counts.RUNNING, 0);

        const batchResultsResponse = await fetch(
          studioUrl + "/api/property-passport/batch-draft/" + batchStart.batchId + "/results?offset=0&limit=20",
          { cache: "no-store" },
        );
        assert.equal(batchResultsResponse.status, 200);
        const batchResultsBody = await batchResultsResponse.json() as {
          passportId: string;
          passportVersion: number;
          constructionStage: string;
          totalCount: number;
          results: Array<{
            lotId: string;
            status: string;
            variants: Array<{ id: string; title: string; description: string; displayedCharacteristics: string[]; claims: Array<{ claim: string; provenance: Record<string, unknown> }> }>;
          }>;
        };
        assert.equal(batchResultsBody.passportId, multiPhasePassportId);
        assert.equal(batchResultsBody.passportVersion, 10);
        assert.equal(batchResultsBody.constructionStage, "UNDER_CONSTRUCTION");
        assert.equal(batchResultsBody.totalCount, 2);
        assert.deepEqual(batchResultsBody.results.map(item => item.lotId).sort(), [lotOneId, lotTwoId].sort());
        for (const item of batchResultsBody.results) {
          assert.equal(item.status, "GENERATED");
          assert.ok(item.variants.length > 0, "each generated lot must expose its persisted draft versions");
          const primary = item.variants[0]!;
          assert.ok(primary.id);
          assert.ok(primary.title.trim());
          assert.ok(primary.description.trim());
          if (item.lotId === lotOneId) {
            assert.ok(primary.claims.some(claim => claim.provenance.sourceRecordId === "fact-area"),
              "lot 1 must retain its own verified 42.6 m² area claim");
            assert.ok(primary.displayedCharacteristics.some(value => /42,6/.test(value)),
              "lot 1 must expose its own 42.6 m² structured characteristic");
          } else {
            assert.ok(primary.claims.some(claim => claim.provenance.sourceRecordId === "fact-area-lot-two"),
              "lot 2 must use its own verified 43.1 m² area claim");
            assert.ok(primary.displayedCharacteristics.some(value => /43,1/.test(value)),
              "lot 2 must expose its own 43.1 m² structured characteristic");
            assert.equal(primary.claims.some(claim => claim.provenance.sourceRecordId === "fact-area"), false,
              "lot 2 must never inherit lot 1's area fact");
            assert.equal(primary.claims.some(claim => claim.provenance.sourceRecordId === "fact-elevators"), false,
              "lot 2 must never inherit building 1's elevator fact");
          }

          const lotHistoryResponse = await fetch(studioUrl + "/api/objects/" + item.lotId + "/versions", {
            cache: "no-store",
          });
          assert.equal(lotHistoryResponse.status, 200);
          const lotHistory = await lotHistoryResponse.json() as {
            versions: Array<{ id: string; generator?: Record<string, unknown> }>;
          };
          const persistedBatchDraft = lotHistory.versions.find(version => version.id === primary.id);
          assert.ok(persistedBatchDraft, "the batch result must be present in the selected lot's durable version history");
          assert.equal(persistedBatchDraft?.generator?.passportId, multiPhasePassportId);
          assert.equal(persistedBatchDraft?.generator?.passportVersion, 10);
          assert.equal(persistedBatchDraft?.generator?.selectedLotId, item.lotId);
          assert.equal(persistedBatchDraft?.generator?.constructionStage, "UNDER_CONSTRUCTION");
          assert.equal(persistedBatchDraft?.generator?.provider, "test",
            "the HTTP batch integration must use the deterministic local model fixture, never a paid model call");
          const batchOffer = persistedBatchDraft?.generator?.leadMagnetAttestations as Array<{
            title?: string;
            deliverableSummary?: string;
            operationalEvidence?: { passportVersionId?: string; passportVersion?: number; passportArtifactId?: string };
          }> | undefined;
          assert.equal(batchOffer?.length, 1,
            "the owner-selected complex presentation must flow to every explicitly applicable lot");
          assert.equal(batchOffer?.[0]?.title, "Подробная презентация ЖК");
          assert.equal(batchOffer?.[0]?.deliverableSummary, "Планировки, инфраструктура и условия покупки");
          assert.equal(batchOffer?.[0]?.operationalEvidence?.passportVersionId, approvedBatchPassport.version.id);
          assert.equal(batchOffer?.[0]?.operationalEvidence?.passportVersion, 10);
          assert.equal(batchOffer?.[0]?.operationalEvidence?.passportArtifactId, offerArtifact.id);
        }

        const xmlPreviewResponse = await fetch(studioUrl + "/api/avito/autoload/preview/batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            batchId: batchStart.batchId,
            categoryPath: ["Недвижимость", "Квартиры", "Продажа квартир"],
          }),
        });
        assert.equal(xmlPreviewResponse.status, 200);
        const xmlPreview = await xmlPreviewResponse.json() as {
          complete: boolean;
          valid: boolean;
          published: boolean;
          readOnly: boolean;
          requestedCount: number;
          generatedCount: number;
          recordsValidated: number;
          xml?: string;
          errors: Array<{ code: string; lotId?: string }>;
          warnings: Array<{ code: string; lotId?: string }>;
        };
        assert.equal(xmlPreview.readOnly, true);
        assert.equal(xmlPreview.published, false);
        assert.equal(xmlPreview.requestedCount, 2);
        assert.equal(xmlPreview.generatedCount, 2);
        assert.equal(xmlPreview.recordsValidated, 0,
          "the endpoint must not validate drafts that have REVIEW compliance status");
        assert.equal(xmlPreview.valid, false);
        assert.equal(xmlPreview.complete, false);
        assert.equal(xmlPreview.xml, undefined,
          "the endpoint must not return a partial XML file when any lot is not publishable");
        assert.deepEqual(
          xmlPreview.errors.map((item) => [item.code, item.lotId]).sort(),
          [
            ["CONTENT_COMPLIANCE_NOT_PASSED", lotOneId],
            ["CONTENT_COMPLIANCE_NOT_PASSED", lotTwoId],
          ].sort(),
          "each review-only lot must be reported independently",
        );

        // Seed a positive, immutable review outcome in the disposable test database.
        // The negative path above already proves REVIEW drafts are rejected; this
        // fixture isolates the HTTP feed builder's PASSED + READY success branch.
        const acceptanceStore = new PostgresContentStudioStore(pool);
        for (const item of batchResultsBody.results) {
          const primaryId = item.variants[0]?.id;
          assert.ok(primaryId, "each generated lot must have a persisted primary version");
          const savedApproval = await acceptanceStore.recordAutomatedReview({
            versionId: primaryId!,
            complianceStatus: "PASSED",
            automatedReview: { verdict: "PASS", issues: [], reviewedAt: new Date().toISOString() },
            newBuildAcceptance: {
              status: "READY",
              score: 10,
              maximumScore: 10,
              threshold: 9,
              hardBlockers: [],
              managerQuestions: [],
            },
          });
          assert.equal(savedApproval, true, "the positive review fixture must be persisted against the exact generated version");
        }

        const readyXmlPreviewResponse = await fetch(studioUrl + "/api/avito/autoload/preview/batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            batchId: batchStart.batchId,
            categoryPath: ["Недвижимость", "Квартиры", "Продажа квартир"],
          }),
        });
        assert.equal(readyXmlPreviewResponse.status, 200);
        const readyXmlPreview = await readyXmlPreviewResponse.json() as {
          complete: boolean;
          valid: boolean;
          published: boolean;
          readOnly: boolean;
          requestedCount: number;
          generatedCount: number;
          recordsValidated: number;
          xml?: string;
          errors: Array<{ code: string; lotId?: string }>;
          warnings: Array<{ code: string; lotId?: string }>;
        };
        assert.equal(readyXmlPreview.readOnly, true);
        assert.equal(readyXmlPreview.published, false);
        assert.equal(readyXmlPreview.requestedCount, 2);
        assert.equal(readyXmlPreview.generatedCount, 2);
        assert.equal(readyXmlPreview.recordsValidated, 2,
          JSON.stringify({ errors: readyXmlPreview.errors, warnings: readyXmlPreview.warnings }));
        assert.equal(readyXmlPreview.valid, true,
          JSON.stringify({ errors: readyXmlPreview.errors, warnings: readyXmlPreview.warnings }));
        assert.equal(readyXmlPreview.complete, true,
          JSON.stringify({ errors: readyXmlPreview.errors, warnings: readyXmlPreview.warnings }));
        assert.match(readyXmlPreview.xml ?? "", /<Ad>/);
        assert.match(readyXmlPreview.xml ?? "", /<Title>/);
        assert.match(readyXmlPreview.xml ?? "", new RegExp(lotOneId));
        assert.match(readyXmlPreview.xml ?? "", new RegExp(lotTwoId));

        // Mixed HTTP acceptance: lot 1 remains PASSED/READY while lot 2 is
        // deliberately moved back to REVIEW. The endpoint must report only
        // lot 2 and withhold the whole XML rather than silently dropping it.
        const lotTwoPrimaryId = batchResultsBody.results.find(item => item.lotId === lotTwoId)?.variants[0]?.id;
        assert.ok(lotTwoPrimaryId, "lot 2 must have a persisted primary version");
        const savedLotTwoReview = await acceptanceStore.recordAutomatedReview({
          versionId: lotTwoPrimaryId!,
          complianceStatus: "REVIEW",
          automatedReview: { verdict: "REVIEW", issues: [], reviewedAt: new Date().toISOString() },
          newBuildAcceptance: {
            status: "READY",
            score: 10,
            maximumScore: 10,
            threshold: 9,
            hardBlockers: [],
            managerQuestions: [],
          },
        });
        assert.equal(savedLotTwoReview, true, "the mixed-lot review fixture must be persisted against lot 2 only");
        const mixedXmlPreviewResponse = await fetch(studioUrl + "/api/avito/autoload/preview/batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            batchId: batchStart.batchId,
            categoryPath: ["Недвижимость", "Квартиры", "Продажа квартир"],
          }),
        });
        assert.equal(mixedXmlPreviewResponse.status, 200);
        const mixedXmlPreview = await mixedXmlPreviewResponse.json() as {
          complete: boolean;
          valid: boolean;
          published: boolean;
          readOnly: boolean;
          requestedCount: number;
          generatedCount: number;
          recordsValidated: number;
          xml?: string;
          errors: Array<{ code: string; lotId?: string }>;
        };
        assert.equal(mixedXmlPreview.readOnly, true);
        assert.equal(mixedXmlPreview.published, false);
        assert.equal(mixedXmlPreview.requestedCount, 2);
        assert.equal(mixedXmlPreview.generatedCount, 2);
        assert.equal(mixedXmlPreview.recordsValidated, 1,
          "the still-approved lot must be validated independently of the REVIEW lot");
        assert.equal(mixedXmlPreview.valid, false);
        assert.equal(mixedXmlPreview.complete, false);
        assert.equal(mixedXmlPreview.xml, undefined,
          "a mixed batch must not emit a partial XML file containing only the passing lot");
        assert.deepEqual(
          mixedXmlPreview.errors.map(item => [item.code, item.lotId]),
          [["CONTENT_COMPLIANCE_NOT_PASSED", lotTwoId]],
          "only the deliberately downgraded lot must be reported; lot 1 stays clean",
        );

        // Restart the actual Content Studio process against the same disposable
        // PostgreSQL database. A fresh process must recover the edited version,
        // its exact passport-backed presentation and Avito export characteristics.
        await stopChild(studio);
        const restartedPort = await reserveLocalPort();
        const restartedStudio = spawn(process.execPath, ["--import", "tsx", "scripts/content-studio-server.ts"], {
          cwd: process.cwd(),
          env: {
            ...process.env,
            DATABASE_URL: url,
            CONTENT_STUDIO_HOST: "127.0.0.1",
            CONTENT_STUDIO_ACCESS_PASSWORD: "",
            PORT: String(restartedPort),
            OPENAI_API_KEY: "",
            CONTENT_STUDIO_TEST_COPYWRITER_FIXTURE: "1",
            CONTENT_STUDIO_TEST_AVITO_MCP_FIXTURE: "1",
          },
          stdio: ["ignore", "pipe", "pipe"],
        });
        let restartedOutput = "";
        restartedStudio.stdout?.setEncoding("utf8").on("data", (chunk: string) => { restartedOutput += chunk; });
        restartedStudio.stderr?.setEncoding("utf8").on("data", (chunk: string) => { restartedOutput += chunk; });
        try {
          const restartedUrl = "http://127.0.0.1:" + restartedPort;
          let restartedReady = false;
          for (let attempt = 0; attempt < 80; attempt++) {
            if (restartedStudio.exitCode !== null || restartedStudio.signalCode !== null) break;
            try {
              const health = await fetch(restartedUrl + "/health");
              if (health.ok) { restartedReady = true; break; }
            } catch { /* Wait for the restarted server to bind. */ }
            await new Promise(resolve => setTimeout(resolve, 100));
          }
          assert.ok(restartedReady, "Content Studio did not restart against the persisted database: " + restartedOutput);

          // The durable batch itself, not only an individual edited listing, must
          // remain readable after a real application-process restart.
          const restartedBatchStatusResponse = await fetch(restartedUrl + "/api/property-passport/batch-draft/" + batchStart.batchId, {
            cache: "no-store",
          });
          assert.equal(restartedBatchStatusResponse.status, 200);
          const restartedBatchStatus = await restartedBatchStatusResponse.json() as {
            passportVersion: number;
            counts: { PENDING: number; RUNNING: number; GENERATED: number; BLOCKED: number; FAILED: number };
          };
          assert.equal(restartedBatchStatus.passportVersion, 10);
          assert.deepEqual(restartedBatchStatus.counts, {
            PENDING: 0, RUNNING: 0, GENERATED: 2, BLOCKED: 0, FAILED: 0,
          }, "completed lot checkpoints must survive application-process restart");

          const restartedBatchResultsResponse = await fetch(
            restartedUrl + "/api/property-passport/batch-draft/" + batchStart.batchId + "/results?offset=0&limit=20",
            { cache: "no-store" },
          );
          assert.equal(restartedBatchResultsResponse.status, 200);
          const restartedBatchResults = await restartedBatchResultsResponse.json() as {
            passportId: string;
            passportVersion: number;
            totalCount: number;
            results: Array<{ lotId: string; status: string; variants: Array<{ id: string }> }>;
          };
          assert.equal(restartedBatchResults.passportId, multiPhasePassportId);
          assert.equal(restartedBatchResults.passportVersion, 10);
          assert.equal(restartedBatchResults.totalCount, 2);
          assert.deepEqual(restartedBatchResults.results.map(item => item.lotId).sort(), [lotOneId, lotTwoId].sort());
          for (const item of restartedBatchResults.results) {
            assert.equal(item.status, "GENERATED");
            assert.ok(item.variants.length > 0, "persisted batch results must retain generated draft IDs");
          }

          const restartedHistoryResponse = await fetch(restartedUrl + "/api/objects/" + lotOneId + "/versions", {
            cache: "no-store",
          });
          assert.equal(restartedHistoryResponse.status, 200);
          const restartedHistory = await restartedHistoryResponse.json() as {
            versions: Array<{
              id: string;
              title: string;
              description: string;
              generator?: Record<string, unknown>;
            }>;
          };
          const restartedSuccessor = restartedHistory.versions.find(item => item.id === offerEditBody.versionId);
          assert.ok(restartedSuccessor, "the edited successor must survive a real application-process restart");
          assert.equal(restartedSuccessor?.title, "Сохранённая версия с презентацией");
          assert.equal(restartedSuccessor?.description,
            "Отредактированное объявление. Подробная презентация ЖК содержит планировки, инфраструктуру и условия покупки.");
          assert.deepEqual(restartedSuccessor?.generator?.displayedCharacteristics,
            generatedWithOfferBody.displayedCharacteristics,
            "the exact Avito export characteristics must survive application restart");
          assert.deepEqual(restartedSuccessor?.generator?.leadMagnetAttestations,
            offerOriginalVersion?.generator?.leadMagnetAttestations,
            "the exact presentation attestation must survive application restart");
          assert.equal(restartedSuccessor?.generator?.passportId, multiPhasePassportId);
          assert.equal(restartedSuccessor?.generator?.selectedLotId, lotOneId);

          assert.equal(restartedSuccessor?.generator?.constructionStage, "UNDER_CONSTRUCTION");

          // Vertical CSV -> persisted passport -> approval -> batch generation -> XML preview.
          // This deliberately reuses the same disposable PostgreSQL database and restarted HTTP process.
          const inventoryCsvV1 = [
            "building;unit;property_type;rooms;area;floor;floors_total;price;availability",
            "Корпус 1;1-101;Квартира;1;;4;12;8500000;",
            "Корпус 2;2-202;Квартира;1;;5;12;8700000;",
          ].join("\n");
          const inventoryBytesV1 = Buffer.from(inventoryCsvV1, "utf8");
          const inventoryUploadV1 = await fetch(
            restartedUrl + "/api/property-passport/" + multiPhasePassportId + "/inventory-file",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                fileName: "acceptance-inventory-v1.csv",
                contentBase64: inventoryBytesV1.toString("base64"),
                expectedVersion: 10,
              }),
            },
          );
          assert.equal(inventoryUploadV1.status, 201, "CSV inventory must persist through the real HTTP route: " + await inventoryUploadV1.clone().text());
          const inventoryV1 = await inventoryUploadV1.json() as {
            passportId: string;
            version: { id: string; version: number; status: string };
            artifactId: string;
            sha256: string;
            importedRows: number;
            changedLotIds: string[];
            unchangedLotIds: string[];
          };
          assert.equal(inventoryV1.passportId, multiPhasePassportId);
          assert.equal(inventoryV1.version.version, 11);
          assert.equal(inventoryV1.version.status, "DRAFT");
          assert.equal(inventoryV1.importedRows, 2);
          assert.deepEqual(inventoryV1.changedLotIds.slice().sort(), [lotOneId, lotTwoId].sort());
          assert.deepEqual(inventoryV1.unchangedLotIds, []);
          assert.match(inventoryV1.sha256, /^[a-f0-9]{64}$/);

          const storedInventoryArtifact = await pool.query<{
            passport_version: number;
            file_name: string;
            media_type: string;
            sha256: string;
            byte_size: number;
            content: Buffer;
          }>(
            "SELECT passport_version,file_name,media_type,sha256,byte_size,content FROM property_passport_upload_artifacts WHERE artifact_id=$1",
            [inventoryV1.artifactId],
          );
          assert.equal(storedInventoryArtifact.rowCount, 1);
          assert.equal(Number(storedInventoryArtifact.rows[0]?.passport_version), 11);
          assert.equal(storedInventoryArtifact.rows[0]?.file_name, "acceptance-inventory-v1.csv");
          assert.equal(storedInventoryArtifact.rows[0]?.media_type, "text/csv");
          assert.equal(storedInventoryArtifact.rows[0]?.sha256.trim(), inventoryV1.sha256);
          assert.equal(Number(storedInventoryArtifact.rows[0]?.byte_size), inventoryBytesV1.byteLength);
          assert.ok(storedInventoryArtifact.rows[0]?.content.equals(inventoryBytesV1),
            "the exact uploaded CSV bytes must survive durable storage");

          const duplicateInventoryUpload = await fetch(
            restartedUrl + "/api/property-passport/" + multiPhasePassportId + "/inventory-file",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                fileName: "acceptance-inventory-v1.csv",
                contentBase64: inventoryBytesV1.toString("base64"),
                expectedVersion: 11,
              }),
            },
          );
          assert.equal(duplicateInventoryUpload.status, 200);
          const duplicateInventory = await duplicateInventoryUpload.json() as {
            duplicateFile: boolean;
            version: number;
            sha256: string;
          };
          assert.equal(duplicateInventory.duplicateFile, true);
          assert.equal(duplicateInventory.version, 11);
          assert.equal(duplicateInventory.sha256, inventoryV1.sha256);
          assert.equal((await passportStore.listVersions(multiPhasePassportId)).length, 11,
            "an identical file retry must not append another immutable passport version");

          const inventoryCsvV2 = [
            "building;unit;property_type;rooms;area;floor;floors_total;price;availability",
            "Корпус 1;1-101;Квартира;1;;4;12;8500000;",
            "Корпус 2;2-202;Квартира;2;;5;12;;",
          ].join("\n");
          const inventoryBytesV2 = Buffer.from(inventoryCsvV2, "utf8");
          const inventoryUploadV2 = await fetch(
            restartedUrl + "/api/property-passport/" + multiPhasePassportId + "/inventory-file",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                fileName: "acceptance-inventory-v2.csv",
                contentBase64: inventoryBytesV2.toString("base64"),
                expectedVersion: 11,
              }),
            },
          );
          assert.equal(inventoryUploadV2.status, 201,
            "a changed inventory file must append one new immutable passport version: " + await inventoryUploadV2.clone().text());
          const inventoryV2 = await inventoryUploadV2.json() as {
            version: { id: string; version: number; status: string };
            importedRows: number;
            updatedLots: number;
            unchangedLots: number;
            changedLotIds: string[];
            unchangedLotIds: string[];
          };
          assert.equal(inventoryV2.version.version, 12);
          assert.equal(inventoryV2.version.status, "DRAFT");
          assert.equal(inventoryV2.importedRows, 2);
          assert.equal(inventoryV2.updatedLots, 1);
          assert.equal(inventoryV2.unchangedLots, 1);
          assert.deepEqual(inventoryV2.changedLotIds, [lotTwoId],
            "only the apartment whose area changed may be selected for regeneration");
          assert.deepEqual(inventoryV2.unchangedLotIds, [lotOneId]);

          // A changed inventory value supersedes the earlier observation. Retire
          // only stale observations through the normal, version-bound review route;
          // approval must not bypass the passport's stale-fact review gate.
          let inventoryApprovalExpectedVersion = 12;
          const inventoryDraft = await passportStore.getLatestVersion(multiPhasePassportId);
          assert.equal(inventoryDraft?.version, inventoryApprovalExpectedVersion);
          const staleInventoryFacts = (inventoryDraft?.snapshot.facts ?? []).filter((fact) => fact.status === "STALE");
          assert.ok(staleInventoryFacts.length > 0,
            "changing an imported price must leave the superseded observation explicitly stale");
          for (const staleFact of staleInventoryFacts) {
            const staleReviewResponse = await fetch(
              restartedUrl + "/api/property-passport/" + multiPhasePassportId + "/review",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  expectedVersion: inventoryApprovalExpectedVersion,
                  factId: staleFact.id,
                  action: "REJECT",
                  rationale: "Устаревшее наблюдение цены заменено более новым импортом инвентаря.",
                }),
              },
            );
            assert.equal(staleReviewResponse.status, 201,
              "superseded inventory observations must be explicitly retired before approval: " + await staleReviewResponse.clone().text());
            const staleReview = await staleReviewResponse.json() as { version: { version: number; status: string } };
            inventoryApprovalExpectedVersion = staleReview.version.version;
            assert.equal(staleReview.version.status, "DRAFT");
          }

          const inventoryApprovalResponse = await fetch(
            restartedUrl + "/api/property-passport/" + multiPhasePassportId + "/approve",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ confirmApproval: true, expectedVersion: inventoryApprovalExpectedVersion }),
            },
          );
          assert.equal(inventoryApprovalResponse.status, 201,
            "the imported DRAFT passport must be approved through the real version-bound HTTP route: " + await inventoryApprovalResponse.clone().text());
          const inventoryApproval = await inventoryApprovalResponse.json() as {
            version: { version: number; status: string };
          };
          assert.equal(inventoryApproval.version.version, inventoryApprovalExpectedVersion + 1);
          assert.equal(inventoryApproval.version.status, "APPROVED");

          const inventoryBatchResponse = await fetch(restartedUrl + "/api/property-passport/batch-draft", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              passportId: multiPhasePassportId,
              expectedPassportVersion: inventoryApproval.version.version,
              selectedLotIds: inventoryV2.changedLotIds,
              constructionStage: "UNDER_CONSTRUCTION",
              buyerBrief: { primaryGoal: "Подобрать квартиру с подтверждёнными характеристиками." },
            }),
          });
          assert.equal(inventoryBatchResponse.status, 202,
            "the approved CSV-derived snapshot must enter the existing batch generator");
          const inventoryBatch = await inventoryBatchResponse.json() as {
            batchId: string;
            requestedCount: number;
            uniqueCount: number;
          };
          assert.ok(inventoryBatch.batchId);
          assert.equal(inventoryBatch.requestedCount, 1);
          assert.equal(inventoryBatch.uniqueCount, 1);

          let inventoryBatchStatus: {
            passportVersion: number;
            counts: { PENDING: number; RUNNING: number; GENERATED: number; BLOCKED: number; FAILED: number };
          } | undefined;
          for (let attempt = 0; attempt < 120; attempt++) {
            const statusResponse = await fetch(
              restartedUrl + "/api/property-passport/batch-draft/" + inventoryBatch.batchId,
              { cache: "no-store" },
            );
            assert.equal(statusResponse.status, 200);
            inventoryBatchStatus = await statusResponse.json() as NonNullable<typeof inventoryBatchStatus>;
            if (inventoryBatchStatus.counts.PENDING === 0 && inventoryBatchStatus.counts.RUNNING === 0) break;
            await new Promise(resolve => setTimeout(resolve, 50));
          }
          assert.ok(inventoryBatchStatus, "CSV-derived batch must expose durable status");
          assert.equal(inventoryBatchStatus.passportVersion, inventoryApproval.version.version);
          assert.deepEqual(inventoryBatchStatus.counts, {
            PENDING: 0, RUNNING: 0, GENERATED: 1, BLOCKED: 0, FAILED: 0,
          }, "only the changed apartment must be generated from the approved imported snapshot");

          const inventoryBatchResultsResponse = await fetch(
            restartedUrl + "/api/property-passport/batch-draft/" + inventoryBatch.batchId + "/results?offset=0&limit=20",
            { cache: "no-store" },
          );
          assert.equal(inventoryBatchResultsResponse.status, 200);
          const inventoryBatchResults = await inventoryBatchResultsResponse.json() as {
            passportId: string;
            passportVersion: number;
            totalCount: number;
            results: Array<{ lotId: string; status: string; variants: Array<{ id: string }> }>;
          };
          assert.equal(inventoryBatchResults.passportId, multiPhasePassportId);
          assert.equal(inventoryBatchResults.passportVersion, inventoryApproval.version.version);
          assert.equal(inventoryBatchResults.totalCount, 1);
          assert.deepEqual(inventoryBatchResults.results.map(item => item.lotId), [lotTwoId]);
          assert.equal(inventoryBatchResults.results[0]?.status, "GENERATED");
          const inventoryPrimaryId = inventoryBatchResults.results[0]?.variants[0]?.id;
          assert.ok(inventoryPrimaryId, "the changed apartment must have a persisted primary draft");

          // As in the existing XML acceptance, seed a synthetic review outcome only
          // to exercise the read-only preview contract; this is not editorial approval.
          const inventoryAcceptanceStore = new PostgresContentStudioStore(pool);
          assert.equal(await inventoryAcceptanceStore.recordAutomatedReview({
            versionId: inventoryPrimaryId!,
            complianceStatus: "PASSED",
            automatedReview: { verdict: "PASS", issues: [], reviewedAt: new Date().toISOString() },
            newBuildAcceptance: {
              status: "READY",
              score: 10,
              maximumScore: 10,
              threshold: 9,
              hardBlockers: [],
              managerQuestions: [],
            },
          }), true);
          const inventoryXmlResponse = await fetch(restartedUrl + "/api/avito/autoload/preview/batch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              batchId: inventoryBatch.batchId,
              categoryPath: ["Недвижимость", "Квартиры", "Продажа квартир"],
            }),
          });
          assert.equal(inventoryXmlResponse.status, 200);
          const inventoryXml = await inventoryXmlResponse.json() as {
            valid: boolean;
            complete: boolean;
            published: boolean;
            readOnly: boolean;
            requestedCount: number;
            generatedCount: number;
            recordsValidated: number;
            xml?: string;
            errors: Array<{ code: string; lotId?: string }>;
            warnings: Array<{ code: string; lotId?: string }>;
          };
          assert.equal(inventoryXml.readOnly, true);
          assert.equal(inventoryXml.published, false);
          assert.equal(inventoryXml.requestedCount, 1);
          assert.equal(inventoryXml.generatedCount, 1);
          assert.equal(inventoryXml.recordsValidated, 1,
            JSON.stringify({ errors: inventoryXml.errors, warnings: inventoryXml.warnings }));
          assert.equal(inventoryXml.valid, true,
            JSON.stringify({ errors: inventoryXml.errors, warnings: inventoryXml.warnings }));
          assert.equal(inventoryXml.complete, false,
            "the preview must remain explicitly incomplete while imported operator-confirmed attributes are excluded: " +
              JSON.stringify({ errors: inventoryXml.errors, warnings: inventoryXml.warnings }));
          assert.ok(inventoryXml.warnings.some(item => item.code === "FACT_NOT_VERIFIED"),
            "operator-confirmed CSV attributes must not be silently promoted to verified Avito facts");
          assert.equal(inventoryXml.xml ?? "", "",
            "an incomplete preview must not emit a partial XML document");
        } finally {
          await stopChild(restartedStudio);
        }

      } finally {
        await stopChild(studio);
      }

    } finally {
      await pool.end();
    }

    const second = await runMigrations(url);
    assert.equal(second.code, 0, "second migration run must be idempotent:\n" + second.output);
    const verify = new pg.Pool({ connectionString: url, max: 1 });
    try {
      const applied = await verify.query<{ filename: string; checksum: string }>(
        "SELECT filename, checksum FROM schema_migrations ORDER BY filename",
      );
      assert.deepEqual(applied.rows, firstSnapshot,
        "re-running migrations must not add, mutate or reorder migration records");
    } finally {
      await verify.end();
    }
  } finally {
    await admin.query('DROP DATABASE IF EXISTS "' + database + '"').catch((error: unknown) => {
      process.stderr.write("Could not clean up migration acceptance database " + database + ": " + String(error) + "\\n");
    });
    await admin.end();
  }
});
