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
import type { PropertyPassportVersion } from "../src/domain/property-passport.js";
import { approvePropertyPassportVersion } from "../src/application/property/approve-property-passport-version.js";
import type { ContentVersion, Property } from "../src/domain/model.js";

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
      ];
      const tables = await pool.query<{ table_name: string }>(
        "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'",
      );
      const tableNames = new Set(tables.rows.map(row => row.table_name));
      for (const table of requiredTables) {
        assert.ok(tableNames.has(table), "missing migrated passport table " + table);
      }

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
      await assert.rejects(
        () => store.recordOperatorReview({
          contentVersionId: selectedId, decision: "APPROVED",
          rationale: "Cannot approve a version with REVIEW status.",
          reviewerLabel: "Synthetic operator",
        }),
        /PASSED/i,
        "manager approval must be blocked until editorial compliance passes",
      );
      const operatorReview = await store.recordOperatorReview({
        contentVersionId: approvalVersion.id,
        decision: "APPROVED",
        rationale: "Facts and text have been checked against the approved passport.",
        reviewerLabel: "Synthetic manager",
      });
      assert.equal(operatorReview.decision, "APPROVED");
      const historyWithOperatorReview = await store.listVersions(propertyId);
      assert.equal(historyWithOperatorReview.find(v => v.id === approvalVersion.id)?.operatorReview?.decision, "APPROVED");
      assert.equal(historyWithOperatorReview.find(v => v.id === editedApprovalId)?.operatorReview, undefined,
        "the original version's manager decision must not appear on its edited successor");
      await assert.rejects(
        () => store.recordOperatorReview({
          contentVersionId: editedApprovalId, decision: "APPROVED",
          rationale: "Raw edited successor has not been rechecked.",
          reviewerLabel: "Synthetic manager",
        }),
        /PASSED/i,
        "the edited successor must require its own successful editorial review before manager approval",
      );
      const historyAfterRejectedSuccessorApproval = await store.listVersions(propertyId);
      assert.equal(historyAfterRejectedSuccessorApproval.find(v => v.id === approvalVersion.id)?.operatorReview?.decision, "APPROVED");
      assert.equal(historyAfterRejectedSuccessorApproval.find(v => v.id === editedApprovalId)?.operatorReview, undefined);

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
      const lotOneId = "lot-one-" + randomUUID();
      const lotTwoId = "lot-two-" + randomUUID();
      const sourceId = "source-" + randomUUID();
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
        ["evidence-app-courtyard", "applicability/complex-courtyard"],
        ["evidence-app-elevators", "applicability/building-elevators"],
      ].map(([id, locator]) => ({
        id: id!,
        sourceId,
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

      const stalePassportApproval: ContentVersion = {
        id: randomUUID(), propertyId, title: "Stale passport approval candidate",
        description: "Synthetic text generated from passport version 2",
        sellingPoints: [], claims: [],
        generator: {
          provider: "test", model: "fixture", promptVersion: "stale-passport-approval-v1",
          passportId: multiPhasePassportId, passportVersion: 2, selectedLotId: lotOneId,
          newBuildAcceptance: { status: "READY", score: 10, maximumScore: 10, threshold: 9, hardBlockers: [], managerQuestions: [] },
        },
        complianceStatus: "PASSED", createdAt: new Date().toISOString(),
      };
      await store.saveDraft(property, [stalePassportApproval]);
      await assert.rejects(
        () => store.recordOperatorReview({
          contentVersionId: stalePassportApproval.id, decision: "APPROVED",
          rationale: "Проверка устаревшей версии паспорта должна быть отклонена.",
          reviewerLabel: "Synthetic manager",
        }),
        /изменилась версия паспорта/i,
        "an otherwise passing listing must not be approved after its source passport has advanced",
      );

      const currentPassportApproval: ContentVersion = {
        ...stalePassportApproval,
        id: randomUUID(),
        title: "Current passport approval candidate",
        generator: { ...stalePassportApproval.generator, passportVersion: 3 },
        createdAt: new Date().toISOString(),
      };
      await store.saveDraft(property, [currentPassportApproval]);
      const currentReview = await store.recordOperatorReview({
        contentVersionId: currentPassportApproval.id, decision: "APPROVED",
        rationale: "Текст сверён с последней версией паспорта.",
        reviewerLabel: "Synthetic manager",
      });
      assert.equal(currentReview.decision, "APPROVED",
        "a listing tied to the latest passport version remains eligible for manager approval");
      const passportBoundVersions = await store.listVersions(propertyId);
      assert.equal(passportBoundVersions.find(item => item.id === stalePassportApproval.id)?.passportSourceCurrent, false,
        "history must mark an approved-or-review version stale after its source passport advances");
      assert.equal(passportBoundVersions.find(item => item.id === currentPassportApproval.id)?.passportSourceCurrent, true,
        "history must mark a version based on the latest passport as current");

      const normalizedFacts = await passportStore.listNormalizedFacts(multiPhasePassportId, { limit: 20 });
      assert.equal(normalizedFacts.total, 3);
      assert.deepEqual(new Set(normalizedFacts.facts.map(item => item.scope)),
        new Set(["COMPLEX", "BUILDING", "LOT"]));
      assert.ok(normalizedFacts.facts.every(item => item.version === 3),
        "normalized read model must expose facts from the latest immutable version only");
      assert.equal(normalizedFacts.facts.find(item => item.factKey === "building.elevators")?.normalizedValue, 2,
        "JSONB must preserve numeric normalized values");
      const historicalNormalizedFacts = await passportStore.listNormalizedFacts(multiPhasePassportId, { version: 2, limit: 20 });
      assert.equal(historicalNormalizedFacts.total, 3);
      assert.ok(historicalNormalizedFacts.facts.every(item => item.version === 2),
        "an explicit historical query must read version 2 rather than silently returning the latest snapshot");

      const latestView = await pool.query<{ fact_id: string; passport_version: number }>(
        "SELECT fact_id, passport_version FROM property_passport_latest_facts WHERE passport_id=$1 ORDER BY fact_id",
        [multiPhasePassportId],
      );
      assert.equal(latestView.rowCount, 3);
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
      const studio = spawn(process.execPath, ["--import", "tsx", "scripts/content-studio-server.ts"], {
        cwd: process.cwd(),
        env: {
          ...process.env,
          DATABASE_URL: url,
          CONTENT_STUDIO_HOST: "127.0.0.1",
          CONTENT_STUDIO_ACCESS_PASSWORD: "",
          PORT: String(port),
          OPENAI_API_KEY: "",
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

        // Add a fresh, explicitly checked availability fact to a new immutable passport
        // version so the successful edit route exercises the real lot-readiness contract.
        const passportBeforeEdit = await passportStore.getLatestVersion(multiPhasePassportId);
        assert.equal(passportBeforeEdit?.version, 4);
        const availabilitySource = {
          id: "source-availability",
          kind: "AUTHORIZED_INVENTORY" as const,
          authority: "AUTHORIZED_INVENTORY" as const,
          evidenceClass: "C" as const,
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
          id: "fact-availability-lot-one",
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
        assert.equal(savedVersionFive.validation.status, "VALID");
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
        const editLotPropertyId = randomUUID();
        const editLotProperty: Property = {
          ...property,
          id: editLotPropertyId,
          complex: "Synthetic multi-phase complex",
          areaM2: 42.6,
          provenance: { area: { source: "operator", sourceRecordId: "SYN-LOT-AREA",
            observedAt: createdAt, evidenceReference: "evidence-area" } },
        };
        const approvedEditSourceId = randomUUID();
        const approvedEditSource: ContentVersion = {
          id: approvedEditSourceId,
          propertyId: editLotPropertyId,
          title: "Approved source title",
          description: "Approved source description.",
          sellingPoints: [],
          claims: [{
            claim: "areaM2=42.6 м²",
            provenance: { source: "operator", sourceRecordId: "SYN-LOT-AREA",
              observedAt: createdAt, evidenceReference: "evidence-area" },
          }],
          generator: {
            provider: "test", model: "fixture", promptVersion: "http-edit-lineage-v1",
            passportId: multiPhasePassportId, passportVersion: 6, selectedLotId: lotOneId,
            angle: "FACT_FIRST", constructionStage: "UNDER_CONSTRUCTION",
            newBuildAcceptance: {
              status: "READY", score: 10, maximumScore: 10, threshold: 9,
              hardBlockers: [], managerQuestions: [],
            },
          },
          complianceStatus: "PASSED",
          createdAt,
        };
        assert.equal(await store.saveDraft(editLotProperty, [approvedEditSource]), true);
        const sourceDecision = await store.recordOperatorReview({
          contentVersionId: approvedEditSourceId,
          decision: "APPROVED",
          rationale: "Исходная версия одобрена до редактирования.",
          reviewerLabel: "Synthetic HTTP manager",
        });
        assert.equal(sourceDecision.decision, "APPROVED");

        const successfulEditResponse = await fetch(studioUrl + "/api/property-passport/review-edit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passportId: multiPhasePassportId, passportVersion: 6, selectedLotId: lotOneId,
            constructionStage: "UNDER_CONSTRUCTION", originalVersionId: approvedEditSourceId,
            angle: "FACT_FIRST", title: "Re-reviewed successor title",
            description: "Re-reviewed successor description based on the verified lot area.",
          }),
        });
        assert.equal(successfulEditResponse.status, 200,
          "a valid edit against the latest approved passport must complete through the HTTP route");
        const successfulEditBody = await successfulEditResponse.json() as {
          saved: boolean; versionId: string; managerDecision: string; publicationReady: boolean;
        };
        assert.equal(successfulEditBody.saved, true);
        assert.equal(successfulEditBody.managerDecision, "NOT_REVIEWED");
        assert.equal(successfulEditBody.publicationReady, false);
        assert.equal((successfulEditBody as unknown as { automatedChecksPassed?: boolean }).automatedChecksPassed, true,
          "the edit fixture must be fully ready after fresh availability and a lot-specific unit plan are supplied");
        assert.notEqual(successfulEditBody.versionId, approvedEditSourceId);
        const editedLotHistory = await store.listVersions(lotOneId);
        const unchangedSource = editedLotHistory.find(item => item.id === approvedEditSourceId);
        const successor = editedLotHistory.find(item => item.id === successfulEditBody.versionId);
        assert.equal(unchangedSource?.title, "Approved source title");
        assert.equal(unchangedSource?.operatorReview?.decision, "APPROVED");
        assert.ok(successor, "the re-reviewed successor must be persisted in version history");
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
        assert.equal(successor?.passportSourceCurrent, true);

        // Manager approval must apply to the edited successor itself, not merely
        // to the approved source version. Read it back through a fresh store instance.
        const successorApprovalResponse = await fetch(studioUrl + "/api/versions/" + successfulEditBody.versionId + "/operator-review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision: "APPROVED",
            rationale: "Проверена именно новая редакция, её факты и соответствие выбранной квартире.",
            reviewerLabel: "Synthetic successor reviewer",
          }),
        });
        assert.equal(successorApprovalResponse.status, 201,
          "manager approval must accept the exact freshly re-reviewed successor");
        const successorApprovalBody = await successorApprovalResponse.json() as {
          saved: boolean; operatorReview: { decision: string; reviewerLabel: string };
        };
        assert.equal(successorApprovalBody.saved, true);
        assert.equal(successorApprovalBody.operatorReview.decision, "APPROVED");
        assert.equal(successorApprovalBody.operatorReview.reviewerLabel, "Synthetic successor reviewer");

        const reloadedStore = new PostgresContentStudioStore(pool);
        const reloadedHistory = await reloadedStore.listVersions(lotOneId);
        const reloadedSource = reloadedHistory.find(item => item.id === approvedEditSourceId);
        const reloadedSuccessor = reloadedHistory.find(item => item.id === successfulEditBody.versionId);
        assert.equal(reloadedSource?.operatorReview?.decision, "APPROVED",
          "the original approval must remain attached to the original source version");
        assert.equal(reloadedSuccessor?.operatorReview?.decision, "APPROVED",
          "a fresh store read must recover the successor's persisted approval");
        assert.equal(reloadedSuccessor?.operatorReview?.reviewerLabel, "Synthetic successor reviewer");
        assert.equal(
          (reloadedSuccessor?.generator as unknown as Record<string, unknown> | undefined)?.editedFromVersionId,
          approvedEditSourceId,
          "the approved successor must retain its immutable edit lineage");
        assert.equal(reloadedSuccessor?.propertyId, lotOneId);
        assert.equal(reloadedSuccessor?.complianceStatus, "PASSED");
        assert.equal(reloadedSuccessor?.passportSourceCurrent, true);
        assert.equal(reloadedSuccessor?.generator?.passportId, multiPhasePassportId);
        assert.equal(reloadedSuccessor?.generator?.passportVersion, 6);
        assert.equal(reloadedSuccessor?.generator?.selectedLotId, lotOneId);
        assert.equal(reloadedSuccessor?.generator?.constructionStage, "UNDER_CONSTRUCTION");
        assert.equal(reloadedSuccessor?.generator?.newBuildAcceptance?.status, "READY");
        assert.deepEqual(reloadedSuccessor?.generator?.newBuildAcceptance?.hardBlockers, [],
          "the persisted approved successor must satisfy every automated export prerequisite");

        const successorHistoryResponse = await fetch(studioUrl + "/api/objects/" + lotOneId + "/versions", { cache: "no-store" });
        assert.equal(successorHistoryResponse.status, 200);
        const successorHistoryBody = await successorHistoryResponse.json() as {
          versions: Array<{ id: string; operatorReview?: { decision: string } }>;
        };
        assert.equal(successorHistoryBody.versions.find(item => item.id === successfulEditBody.versionId)?.operatorReview?.decision, "APPROVED",
          "the HTTP history must expose the approval attached to the exact successor version");

        const staleEditResponse = await fetch(studioUrl + "/api/property-passport/review-edit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            passportId: staleEditPassportId,
            passportVersion: 1,
            selectedLotId: propertyId,
            constructionStage: "UNDER_CONSTRUCTION",
            originalVersionId: staleEditOriginalId,
            angle: "FACT_FIRST",
            title: "Edited against an old passport",
            description: "This edit must not be persisted because its source snapshot is stale.",
          }),
        });
        assert.equal(staleEditResponse.status, 409);
        const staleEditBody = await staleEditResponse.json() as { status?: string };
        assert.equal(staleEditBody.status, "PASSPORT_VERSION_STALE");
        const staleEditHistory = await store.listVersions(propertyId);
        assert.equal(staleEditHistory.filter(version =>
          (version.generator as unknown as Record<string, unknown> | undefined)?.editedFromVersionId === staleEditOriginalId,
        ).length, 0, "a stale passport edit must not create a successor content version");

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
        const blockedApprovalResponse = await fetch(studioUrl + "/api/versions/" + selectedId + "/operator-review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision: "APPROVED",
            rationale: "This version has not passed the editorial review.",
            reviewerLabel: "Synthetic HTTP manager",
          }),
        });
        assert.equal(blockedApprovalResponse.status, 409);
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
