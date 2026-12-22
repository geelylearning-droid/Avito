import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import type { PropertyPassportVersion } from "../src/domain/property-passport.js";
import { PostgresPropertyPassportStore } from "../src/infrastructure/db/postgres-property-passport-store.js";
import { PostgresPropertyResearchStore } from "../src/infrastructure/db/postgres-property-research-store.js";
import { reviewPassportFact } from "../src/application/property/review-passport-fact.js";

const html = "<html><title>ЖК Пример</title></html>";
const bytes = Buffer.from(html, "utf8");
const sha256 = createHash("sha256").update(bytes).digest("hex");

const version: PropertyPassportVersion = {
  id: "passport-version-1",
  passportId: "passport-1",
  version: 1,
  status: "DRAFT",
  createdAt: "2026-12-18T12:00:00.000Z",
  createdBy: "collector-service",
  snapshot: {
    schemaVersion: "1.0",
    passportId: "passport-1",
    createdAt: "2026-12-18T12:00:00.000Z",
    complex: { id: "complex-1", name: "ЖК Пример", city: "Воронеж" },
    buildings: [],
    lots: [],
    sources: [{
      id: "source-1",
      kind: "DEVELOPER_WEBSITE",
      authority: "OFFICIAL_DEVELOPER",
      evidenceClass: "A",
      title: "Официальный сайт",
      url: "https://developer.example.org",
      accessStatus: "ALLOWED",
      registeredAt: "2026-12-18T12:00:00.000Z",
    }],
    artifacts: [{
      id: "artifact-1",
      sourceId: "source-1",
      url: "https://developer.example.org/",
      mediaType: "text/html",
      sha256,
      byteSize: bytes.byteLength,
      capturedAt: "2026-12-18T12:00:00.000Z",
    }],
    evidence: [{
      id: "evidence-1",
      sourceId: "source-1",
      artifactId: "artifact-1",
      locatorKind: "CSS_SELECTOR",
      locator: "title",
      excerpt: "ЖК Пример",
    }],
    facts: [{
      id: "fact-1",
      factKey: "complex.name",
      scope: "COMPLEX",
      subjectId: "complex-1",
      rawValue: "ЖК Пример",
      normalizedValue: "ЖК Пример",
      sourceId: "source-1",
      evidenceId: "evidence-1",
      status: "CANDIDATE",
      extractionMethod: "FIELD_MAPPING",
      confidence: 0.7,
      observedAt: "2026-12-18T12:00:00.000Z",
    }],
    media: [],
  },
};


const docxBytes = Buffer.from("synthetic docx upload bytes", "utf8");
const docxSha256 = createHash("sha256").update(docxBytes).digest("hex");
const docxArtifact = {
  id: "docx-artifact-1",
  sourceId: "source-1",
  storageRef: "artifact:docx-artifact-1",
  mediaType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  sha256: docxSha256,
  byteSize: docxBytes.byteLength,
  capturedAt: "2026-12-18T13:00:00.000Z",
};
const docxVersion: PropertyPassportVersion = {
  ...version,
  id: "passport-version-docx-1",
  snapshot: {
    ...version.snapshot,
    sources: version.snapshot.sources.map((source) => ({ ...source, kind: "OPERATOR" as const, authority: "OPERATOR_CONFIRMATION" as const, title: "Загруженный менеджером документ" })),
    artifacts: [docxArtifact],
    evidence: [{ ...version.snapshot.evidence[0]!, artifactId: docxArtifact.id }],
  },
};

function fakePool(options: { failOnArtifact?: boolean; failOnUpload?: boolean; failOnProjection?: boolean } = {}) {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  let released = false;
  const pool = {
    async connect() {
      return {
        async query(sql: string, params?: unknown[]) {
          calls.push({ sql, params });
          if (options.failOnArtifact && sql.includes("INSERT INTO property_source_artifacts")) {
            throw new Error("artifact insert failed");
          }
          if (options.failOnUpload && sql.includes("INSERT INTO property_passport_upload_artifacts")) {
            throw new Error("upload insert failed");
          }
          if (options.failOnProjection && sql.includes("INSERT INTO property_passport_facts")) {
            throw new Error("fact projection insert failed");
          }
          return { rows: [] };
        },
        release() { released = true; },
      };
    },
  };
  return { pool, calls, wasReleased: () => released };
}

test("lists the latest passport snapshot per object with manager-facing labels", async () => {
  const calls: Array<{ sql: string; params?: unknown[] }> = []; let released = false;
  const pool = { async connect() { return {
    async query(sql: string, params?: unknown[]) { calls.push({ sql, params }); return { rows: [{
      passport_id: "passport-2", version: 3, status: "DRAFT", created_at: "2026-12-19T10:00:00.000Z", created_by: "manager",
      complex_name: "ЖК Северный парк", city: "Воронеж", building_count: 2, lot_count: 14,
    }] }; }, release() { released = true; },
  }; } };
  const items = await new PostgresPropertyPassportStore(pool).listLatestPassports(25, 5);
  assert.deepEqual(items, [{ passportId: "passport-2", version: 3, status: "DRAFT",
    createdAt: "2026-12-19T10:00:00.000Z", createdBy: "manager", complexName: "ЖК Северный парк",
    city: "Воронеж", buildingCount: 2, lotCount: 14 }]);
  assert.match(calls[0]?.sql ?? "", /DISTINCT ON \(passport_id\)/);
  assert.match(calls[0]?.sql ?? "", /ORDER BY passport_id, version DESC/);
  assert.deepEqual(calls[0]?.params, [25, 5]); assert.equal(released, true);
});

test("rejects unsafe passport list pagination before querying", async () => {
  const fake = fakePool();
  await assert.rejects(() => new PostgresPropertyPassportStore(fake.pool).listLatestPassports(101, 0), /pagination is invalid/);
  assert.equal(fake.calls.length, 0);
});
test("saves immutable passport snapshot and raw HTML artifact in one transaction", async () => {
  const fake = fakePool();
  const store = new PostgresPropertyPassportStore(fake.pool);
  const result = await store.saveVersion({
    version,
    rawArtifacts: [{ artifactId: "artifact-1", content: bytes }],
  });

  assert.deepEqual(result, {
    versionId: "passport-version-1",
    passportId: "passport-1",
    version: 1,
    artifactCount: 1,
    validation: result.validation,
  });
  assert.equal(result.validation.status, "NEEDS_REVIEW");
  assert.equal(fake.calls[0]?.sql, "BEGIN");
  assert.match(fake.calls[1]?.sql ?? "", /pg_advisory_xact_lock/);
  assert.deepEqual(fake.calls[1]?.params, ["passport-1"]);
  assert.equal(fake.calls.at(-1)?.sql, "COMMIT");
  assert.match(fake.calls[2]?.sql ?? "", /INSERT INTO property_passport_versions/);
  const factInsert = fake.calls.find((call) => call.sql.includes("INSERT INTO property_passport_facts"));
  const artifactInsert = fake.calls.find((call) => call.sql.includes("INSERT INTO property_source_artifacts"));
  assert.ok(factInsert);
  assert.equal(factInsert.params?.[3], "complex.name");
  assert.equal(factInsert.params?.[4], "COMPLEX");
  assert.equal(factInsert.params?.[6], JSON.stringify("ЖК Пример"));
  assert.ok(artifactInsert);
  assert.equal(artifactInsert.params?.[8] instanceof Buffer, true);
  assert.equal(fake.wasReleased(), true);
});

test("rejects raw content whose bytes do not match immutable artifact metadata before opening a transaction", async () => {
  const fake = fakePool();
  const store = new PostgresPropertyPassportStore(fake.pool);
  await assert.rejects(() => store.saveVersion({
    version,
    rawArtifacts: [{ artifactId: "artifact-1", content: Buffer.from("<html>tampered</html>", "utf8") }],
  }), /does not match/i);
  assert.equal(fake.calls.length, 0);
  assert.equal(fake.wasReleased(), false);
});

test("rolls back the passport snapshot if raw artifact persistence fails", async () => {
  const fake = fakePool({ failOnArtifact: true });
  const store = new PostgresPropertyPassportStore(fake.pool);
  await assert.rejects(() => store.saveVersion({
    version,
    rawArtifacts: [{ artifactId: "artifact-1", content: bytes }],
  }), /artifact insert failed/i);
  assert.equal(fake.calls.at(-1)?.sql, "ROLLBACK");
  assert.equal(fake.wasReleased(), true);
});

test("refuses a passport snapshot with blocking validation issues", async () => {
  const fake = fakePool();
  const store = new PostgresPropertyPassportStore(fake.pool);
  const invalid = {
    ...version,
    snapshot: { ...version.snapshot, complex: { id: "", name: "", city: "" } },
  } as PropertyPassportVersion;
  await assert.rejects(() => store.saveVersion({ version: invalid, rawArtifacts: [] }), /blocking issues/i);
  assert.equal(fake.calls.length, 0);
});

test("does not persist an APPROVED version while any fact remains a candidate", async () => {
  const fake = fakePool();
  const store = new PostgresPropertyPassportStore(fake.pool);
  const approved = {
    ...version,
    status: "APPROVED" as const,
    approvedBy: "manager-1",
    approvedAt: "2026-12-18T13:00:00.000Z",
  };
  await assert.rejects(() => store.saveVersion({
    version: approved,
    rawArtifacts: [{ artifactId: "artifact-1", content: bytes }],
  }), /unreviewed approved snapshot/i);
  assert.equal(fake.calls.length, 0);
});

test("requires every referenced HTML artifact to exist durably in this or an earlier version", async () => {
  const fake = fakePool();
  const store = new PostgresPropertyPassportStore(fake.pool);
  await assert.rejects(() => store.saveVersion({
    version,
    rawArtifacts: [],
  }), /missing from durable storage/i);
  assert.equal(fake.calls.at(-1)?.sql, "ROLLBACK");
  assert.equal(fake.wasReleased(), true);
});

test("persists original DOCX bytes, safe filename and authenticated uploader with the passport version", async () => {
  const fake = fakePool();
  const store = new PostgresPropertyPassportStore(fake.pool);
  const result = await store.saveVersion({
    version: docxVersion,
    rawArtifacts: [{
      artifactId: docxArtifact.id,
      content: docxBytes,
      fileName: "../Паспорт ЖК.docx",
      uploadedBy: "manager-1",
    }],
  });
  assert.equal(result.artifactCount, 1);
  const insert = fake.calls.find((call) => call.sql.includes("INSERT INTO property_passport_upload_artifacts"));
  assert.ok(insert);
  assert.equal(insert.params?.[4], ".._Паспорт ЖК.docx");
  assert.equal(insert.params?.[8] instanceof Buffer, true);
  assert.equal(insert.params?.[9], "manager-1");
  assert.equal(fake.calls.at(-1)?.sql, "COMMIT");
});

test("rejects DOCX persistence without filename or authenticated uploader metadata before opening a transaction", async () => {
  const fake = fakePool();
  const store = new PostgresPropertyPassportStore(fake.pool);
  await assert.rejects(() => store.saveVersion({
    version: docxVersion,
    rawArtifacts: [{ artifactId: docxArtifact.id, content: docxBytes }],
  }), /safe \.docx filename and an authenticated uploader/i);
  assert.equal(fake.calls.length, 0);
});

test("rolls back a passport version if DOCX upload artifact persistence fails", async () => {
  const fake = fakePool({ failOnUpload: true });
  const store = new PostgresPropertyPassportStore(fake.pool);
  await assert.rejects(() => store.saveVersion({
    version: docxVersion,
    rawArtifacts: [{
      artifactId: docxArtifact.id,
      content: docxBytes,
      fileName: "passport.docx",
      uploadedBy: "manager-1",
    }],
  }), /upload insert failed/i);
  assert.equal(fake.calls.at(-1)?.sql, "ROLLBACK");
  assert.equal(fake.wasReleased(), true);
});

test("lists immutable passport versions and loads the latest snapshot", async () => {
  const db = {
    async connect() {
      return {
        async query(sql: string, params?: unknown[]) {
          if (sql.includes("WHERE passport_id=$1 AND version=$2")) {
            assert.deepEqual(params, ["passport-1", 1]);
            return { rows: [{
              version_id: version.id, passport_id: version.passportId, version: version.version,
              status: version.status, snapshot: JSON.stringify(version.snapshot),
              created_at: version.createdAt, created_by: version.createdBy, approved_by: null, approved_at: null,
            }] };
          }
          if (sql.includes("ORDER BY version DESC LIMIT 1")) {
            return { rows: [{
              version_id: version.id,
              passport_id: version.passportId,
              version: version.version,
              status: version.status,
              snapshot: JSON.stringify(version.snapshot),
              created_at: version.createdAt,
              created_by: version.createdBy,
              approved_by: null,
              approved_at: null,
            }] };
          }
          return { rows: [{
            version_id: version.id,
            passport_id: version.passportId,
            version: version.version,
            status: version.status,
            created_at: version.createdAt,
            created_by: version.createdBy,
          }] };
        },
        release() {},
      };
    },
  };
  const store = new PostgresPropertyPassportStore(db);
  const versions = await store.listVersions("passport-1");
  const latest = await store.getLatestVersion("passport-1");
  const historical = await store.getVersion("passport-1", 1);
  assert.equal(versions[0]?.id, version.id);
  assert.equal(latest?.snapshot.complex.name, "ЖК Пример");
  assert.equal(latest?.status, "DRAFT");
  assert.equal(historical?.version, 1);
  assert.equal(historical?.snapshot.complex.name, "ЖК Пример");
});

test("persists and restores manager review rationale through the canonical PostgreSQL snapshot", async () => {
  const rationale = "Менеджер сверил значение с актуальной проектной декларацией.";
  const reviewedVersion: PropertyPassportVersion = {
    ...version,
    version: 2,
    id: "passport-version-2",
    snapshot: {
      ...version.snapshot,
      facts: version.snapshot.facts.map((fact) => ({
        ...fact,
        status: "REJECTED" as const,
        reviewedBy: "manager-1",
        reviewedAt: "2026-12-18T14:00:00.000Z",
        reviewRationale: rationale,
      })),
    },
  };
  let storedSnapshot = "";
  const db = {
    async connect() {
      return {
        async query(sql: string, params?: unknown[]) {
          if (sql.includes("INSERT INTO property_passport_versions")) {
            storedSnapshot = String(params?.[4] ?? "");
          }
          if (sql.includes("ORDER BY version DESC LIMIT 1")) {
            return { rows: [{
              version_id: reviewedVersion.id,
              passport_id: reviewedVersion.passportId,
              version: reviewedVersion.version,
              status: reviewedVersion.status,
              snapshot: storedSnapshot,
              created_at: reviewedVersion.createdAt,
              created_by: reviewedVersion.createdBy,
              approved_by: null,
              approved_at: null,
            }] };
          }
          if (sql.includes("SELECT source_id, url, media_type, sha256, byte_size FROM property_source_artifacts")) {
            return { rows: [{
              source_id: "source-1",
              url: "https://developer.example.org/",
              media_type: "text/html",
              sha256,
              byte_size: bytes.byteLength,
            }] };
          }
          return { rows: [] };
        },
        release() {},
      };
    },
  };
  const store = new PostgresPropertyPassportStore(db);
  await store.saveVersion({ version: reviewedVersion, rawArtifacts: [] });
  assert.ok(storedSnapshot, "the canonical snapshot must be written to the version row");
  assert.equal(JSON.parse(storedSnapshot).facts[0].reviewRationale, rationale);

  const reopened = await store.getLatestVersion("passport-1");
  assert.equal(reopened?.version, 2);
  assert.equal(reopened?.snapshot.facts[0]?.reviewRationale, rationale);
  assert.equal(reopened?.snapshot.facts[0]?.reviewedBy, "manager-1");
});

test("manager approval survives immutable version save and passport reopen", async () => {
  const reviewedAt = "2026-12-18T15:00:00.000Z";
  const decision = reviewPassportFact({
    passport: version.snapshot,
    factId: "fact-1",
    decision: { action: "APPROVE" },
    reviewerId: "manager-1",
    reviewedAt,
    createId: () => "unused",
  });
  assert.equal(decision.reviewedFact.status, "VERIFIED");
  assert.equal(decision.reviewedFact.reviewedBy, "manager-1");

  const reviewedVersion: PropertyPassportVersion = {
    ...version,
    id: "passport-version-2",
    version: 2,
    snapshot: decision.passport,
    createdAt: reviewedAt,
    createdBy: "manager-1",
  };
  let storedSnapshot = "";
  const db = {
    async connect() {
      return {
        async query(sql: string, params?: unknown[]) {
          if (sql.includes("INSERT INTO property_passport_versions")) {
            storedSnapshot = String(params?.[4] ?? "");
          }
          if (sql.includes("ORDER BY version DESC LIMIT 1")) {
            return { rows: [{
              version_id: reviewedVersion.id,
              passport_id: reviewedVersion.passportId,
              version: reviewedVersion.version,
              status: reviewedVersion.status,
              snapshot: storedSnapshot,
              created_at: reviewedVersion.createdAt,
              created_by: reviewedVersion.createdBy,
              approved_by: null,
              approved_at: null,
            }] };
          }
          if (sql.includes("SELECT source_id, url, media_type, sha256, byte_size FROM property_source_artifacts")) {
            return { rows: [{
              source_id: "source-1",
              url: "https://developer.example.org/",
              media_type: "text/html",
              sha256,
              byte_size: bytes.byteLength,
            }] };
          }
          return { rows: [] };
        },
        release() {},
      };
    },
  };
  const store = new PostgresPropertyPassportStore(db);
  await store.saveVersion({ version: reviewedVersion, rawArtifacts: [] });
  const reopened = await store.getLatestVersion("passport-1");

  assert.equal(reopened?.version, 2);
  assert.equal(reopened?.snapshot.facts[0]?.status, "VERIFIED");
  assert.equal(reopened?.snapshot.facts[0]?.reviewedBy, "manager-1");
  assert.equal(reopened?.snapshot.facts[0]?.reviewedAt, reviewedAt);
  assert.equal(storedSnapshot.length > 0, true);
});

test("manager correction persists both rejected source fact and separately evidenced replacement", async () => {
  const at = "2026-12-18T16:00:00.000Z";
  const input = {
    ...version.snapshot,
    sources: [...version.snapshot.sources, {
      id: "operator-source",
      kind: "OPERATOR" as const,
      authority: "OPERATOR_CONFIRMATION" as const,
      evidenceClass: "A" as const,
      title: "Подтверждение менеджера",
      accessStatus: "ALLOWED" as const,
      registeredAt: at,
    }],
  };
  const decision = reviewPassportFact({
    passport: input,
    factId: "fact-1",
    decision: { action: "CORRECT", value: "ЖК Пример — корпус 1", rationale: "Сверено с карточкой объекта." },
    reviewerId: "manager-1",
    reviewedAt: at,
    createId: (kind) => kind === "fact" ? "fact-corrected" : "evidence-correction",
  });
  const reviewedVersion: PropertyPassportVersion = {
    ...version, id: "passport-version-corrected", version: 2,
    snapshot: decision.passport, createdAt: at, createdBy: "manager-1",
  };
  let storedSnapshot = "";
  const db = {
    async connect() {
      return {
        async query(sql: string, params?: unknown[]) {
          if (sql.includes("INSERT INTO property_passport_versions")) storedSnapshot = String(params?.[4] ?? "");
          if (sql.includes("ORDER BY version DESC LIMIT 1")) return { rows: [{
            version_id: reviewedVersion.id, passport_id: reviewedVersion.passportId,
            version: reviewedVersion.version, status: reviewedVersion.status,
            snapshot: storedSnapshot, created_at: reviewedVersion.createdAt,
            created_by: reviewedVersion.createdBy, approved_by: null, approved_at: null,
          }] };
          if (sql.includes("SELECT source_id, url, media_type, sha256, byte_size FROM property_source_artifacts")) return { rows: [{
            source_id: "source-1", url: "https://developer.example.org/",
            media_type: "text/html", sha256, byte_size: bytes.byteLength,
          }] };
          return { rows: [] };
        },
        release() {},
      };
    },
  };
  const store = new PostgresPropertyPassportStore(db);
  await store.saveVersion({ version: reviewedVersion, rawArtifacts: [] });
  const reopened = await store.getLatestVersion("passport-1");
  const facts = reopened?.snapshot.facts ?? [];
  assert.equal(facts.find((fact) => fact.id === "fact-1")?.status, "REJECTED");
  assert.equal(facts.find((fact) => fact.id === "fact-1")?.reviewRationale, "Сверено с карточкой объекта.");
  assert.equal(facts.find((fact) => fact.id === "fact-corrected")?.status, "OPERATOR_CONFIRMED");
  assert.equal(facts.find((fact) => fact.id === "fact-corrected")?.evidenceId, "evidence-correction");
  assert.equal(reopened?.snapshot.evidence.some((item) => item.id === "evidence-correction"), true);
});

test("manager rejection persists the original observation and rationale after passport reopen", async () => {
  const at = "2026-12-18T16:00:00.000Z";
  const decision = reviewPassportFact({
    passport: version.snapshot,
    factId: "fact-1",
    decision: { action: "REJECT", rationale: "Значение не подтверждено исходным документом." },
    reviewerId: "manager-1",
    reviewedAt: at,
    createId: (kind) => kind + "-unused",
  });
  const reviewedVersion: PropertyPassportVersion = {
    ...version, id: "passport-version-rejected", version: 2,
    snapshot: decision.passport, createdAt: at, createdBy: "manager-1",
  };
  let storedSnapshot = "";
  const db = {
    async connect() {
      return {
        async query(sql: string, params?: unknown[]) {
          if (sql.includes("INSERT INTO property_passport_versions")) storedSnapshot = String(params?.[4] ?? "");
          if (sql.includes("ORDER BY version DESC LIMIT 1")) return { rows: [{
            version_id: reviewedVersion.id, passport_id: reviewedVersion.passportId,
            version: reviewedVersion.version, status: reviewedVersion.status,
            snapshot: storedSnapshot, created_at: reviewedVersion.createdAt,
            created_by: reviewedVersion.createdBy, approved_by: null, approved_at: null,
          }] };
          if (sql.includes("SELECT source_id, url, media_type, sha256, byte_size FROM property_source_artifacts")) return { rows: [{
            source_id: "source-1", url: "https://developer.example.org/",
            media_type: "text/html", sha256, byte_size: bytes.byteLength,
          }] };
          return { rows: [] };
        },
        release() {},
      };
    },
  };
  const store = new PostgresPropertyPassportStore(db);
  await store.saveVersion({ version: reviewedVersion, rawArtifacts: [] });
  const reopened = await store.getLatestVersion("passport-1");
  assert.equal(reopened?.snapshot.facts[0]?.status, "REJECTED");
  assert.equal(reopened?.snapshot.facts[0]?.reviewRationale, "Значение не подтверждено исходным документом.");
  assert.equal(reopened?.snapshot.facts[0]?.reviewedBy, "manager-1");
});

test("manager recheck evidence and checker metadata survive passport reopen", async () => {
  const at = "2026-12-18T16:00:00.000Z";
  const decision = reviewPassportFact({
    passport: version.snapshot,
    factId: "fact-1",
    decision: { action: "RECHECK", rationale: "Повторно сверено с исходной страницей." },
    reviewerId: "manager-1",
    reviewedAt: at,
    createId: (kind) => kind === "evidence" ? "evidence-recheck" : "unused",
  });
  const reviewedVersion: PropertyPassportVersion = {
    ...version, id: "passport-version-rechecked", version: 2,
    snapshot: decision.passport, createdAt: at, createdBy: "manager-1",
  };
  let storedSnapshot = "";
  const db = {
    async connect() {
      return {
        async query(sql: string, params?: unknown[]) {
          if (sql.includes("INSERT INTO property_passport_versions")) storedSnapshot = String(params?.[4] ?? "");
          if (sql.includes("ORDER BY version DESC LIMIT 1")) return { rows: [{
            version_id: reviewedVersion.id, passport_id: reviewedVersion.passportId,
            version: reviewedVersion.version, status: reviewedVersion.status,
            snapshot: storedSnapshot, created_at: reviewedVersion.createdAt,
            created_by: reviewedVersion.createdBy, approved_by: null, approved_at: null,
          }] };
          if (sql.includes("SELECT source_id, url, media_type, sha256, byte_size FROM property_source_artifacts")) return { rows: [{
            source_id: "source-1", url: "https://developer.example.org/",
            media_type: "text/html", sha256, byte_size: bytes.byteLength,
          }] };
          return { rows: [] };
        },
        release() {},
      };
    },
  };
  const store = new PostgresPropertyPassportStore(db);
  await store.saveVersion({ version: reviewedVersion, rawArtifacts: [] });
  const reopened = await store.getLatestVersion("passport-1");
  const fact = reopened?.snapshot.facts[0];
  assert.equal(fact?.checkedAt, at);
  assert.equal(fact?.checkedBy, "manager-1");
  assert.equal(fact?.checkEvidenceId, "evidence-recheck");
  assert.equal(reopened?.snapshot.evidence.some((item) => item.id === "evidence-recheck"), true);
});

test("loads a stored DOCX only after verifying its original bytes and metadata", async () => {
  const uploaded = Buffer.from("stored docx bytes", "utf8");
  const digest = createHash("sha256").update(uploaded).digest("hex");
  const db = {
    async connect() {
      return {
        async query() {
          return { rows: [{
            artifact_id: "docx-artifact-1",
            passport_id: "passport-1",
            source_id: "source-1",
            file_name: "passport.docx",
            media_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            byte_size: uploaded.byteLength,
            sha256: digest,
            content: uploaded,
            uploaded_by: "manager-1",
            uploaded_at: "2026-12-18T13:00:00.000Z",
          }] };
        },
        release() {},
      };
    },
  };
  const store = new PostgresPropertyPassportStore(db);
  const artifact = await store.getUploadArtifact("passport-1", "docx-artifact-1");
  assert.equal(artifact?.fileName, "passport.docx");
  assert.equal(artifact?.uploadedBy, "manager-1");
  assert.equal(artifact?.content.equals(uploaded), true);
  assert.equal(artifact?.sha256, digest);
});

test("persists normalized subjects, sources, evidence and facts in the same version transaction", async () => {
  const fake = fakePool();
  const store = new PostgresPropertyPassportStore(fake.pool);
  await store.saveVersion({
    version,
    rawArtifacts: [{ artifactId: "artifact-1", content: bytes }],
  });
  const sql = fake.calls.map((call) => call.sql).join("\\n");
  for (const table of [
    "property_passport_subjects",
    "property_passport_sources",
    "property_passport_artifacts",
    "property_passport_evidence",
    "property_passport_facts",
  ]) {
    assert.match(sql, new RegExp("INSERT INTO " + table));
  }
  assert.equal(fake.calls.at(-1)?.sql, "COMMIT");
});

test("rolls back the immutable snapshot and artifacts when normalized fact projection fails", async () => {
  const fake = fakePool({ failOnProjection: true });
  const store = new PostgresPropertyPassportStore(fake.pool);
  await assert.rejects(() => store.saveVersion({
    version,
    rawArtifacts: [{ artifactId: "artifact-1", content: bytes }],
  }), /fact projection insert failed/i);
  assert.equal(fake.calls.at(-1)?.sql, "ROLLBACK");
  assert.equal(fake.wasReleased(), true);
});


test("projects explicit building/lot hierarchy, applicability targets and media metadata", async () => {
  const richVersion: PropertyPassportVersion = {
    ...version,
    id: "passport-version-rich",
    snapshot: {
      ...version.snapshot,
      buildings: [{ id: "building-1", complexId: "complex-1", name: "Корпус 1" }],
      lots: [{ id: "lot-1", buildingId: "building-1", unitReference: "Кв. 12" }],
      evidence: [
        ...version.snapshot.evidence,
        {
          id: "evidence-2",
          sourceId: "source-1",
          locatorKind: "MANUAL_CONFIRMATION",
          locator: "manager-review:fact-1",
          excerpt: "Менеджер подтвердил применимость к корпусу 1.",
        },
      ],
      applicability: [{
        id: "applicability-1",
        factId: "fact-1",
        targetScope: "BUILDING",
        targetSubjectIds: ["building-1"],
        evidenceId: "evidence-2",
        rationale: "Подтверждено для конкретного корпуса.",
        reviewedBy: "manager-1",
        reviewedAt: "2026-12-18T14:00:00.000Z",
      }],
      media: [{
        id: "media-1",
        subjectScope: "BUILDING",
        subjectId: "building-1",
        kind: "VISUALIZATION",
        sourceId: "source-1",
        artifactId: "artifact-1",
        rightsStatus: "CONFIRMED",
        displayLabel: "Визуализация корпуса 1",
      }],
    },
  };
  const fake = fakePool();
  const store = new PostgresPropertyPassportStore(fake.pool);
  await store.saveVersion({
    version: richVersion,
    rawArtifacts: [{ artifactId: "artifact-1", content: bytes }],
  });
  const sql = fake.calls.map((call) => call.sql).join("\\n");
  assert.match(sql, /INSERT INTO property_passport_subjects/);
  assert.match(sql, /INSERT INTO property_passport_applicability/);
  assert.match(sql, /INSERT INTO property_passport_applicability_targets/);
  assert.match(sql, /INSERT INTO property_passport_media/);
  assert.equal(fake.calls.at(-1)?.sql, "COMMIT");
});


test("lists normalized facts from latest version with bounded filters and pagination", async () => {
  const fake = fakePool();
  const store = new PostgresPropertyPassportStore(fake.pool);
  const page = await store.listNormalizedFacts("passport-1", {
    scope: "BUILDING", subjectId: "building-1", status: "CANDIDATE", limit: 25, offset: 50,
  });
  assert.deepEqual(page, { facts: [], total: 0, limit: 25, offset: 50 });
  assert.equal(page.facts.length, 0, "an empty latest-version projection returns an empty page, not snapshot fallback");
  const count = fake.calls.find((call) => call.sql.includes("COUNT(*)"));
  const select = fake.calls.find((call) => call.sql.includes("FROM property_passport_facts AS facts") && call.sql.includes("JOIN property_passport_subjects"));
  assert.ok(count);
  assert.ok(select);
  assert.match(count.sql, /MAX\(version\)/);
  assert.match(select.sql, /facts\.subject_scope = \$2/);
  assert.match(select.sql, /facts\.subject_id = \$3/);
  assert.match(select.sql, /facts\.status = \$4/);
  assert.match(select.sql, /LIMIT \$5 OFFSET \$6/);
  assert.deepEqual(select.params, ["passport-1", "BUILDING", "building-1", "CANDIDATE", 25, 50]);
  assert.equal(fake.wasReleased(), true);
});

test("lists normalized facts from an explicitly selected immutable historical version", async () => {
  const fake = fakePool();
  const store = new PostgresPropertyPassportStore(fake.pool);
  const page = await store.listNormalizedFacts("passport-1", { version: 2, scope: "LOT", limit: 10 });
  assert.deepEqual(page, { facts: [], total: 0, limit: 10, offset: 0 });
  const count = fake.calls.find((call) => call.sql.includes("COUNT(*)"));
  const select = fake.calls.find((call) => call.sql.includes("FROM property_passport_facts AS facts") && call.sql.includes("JOIN property_passport_subjects"));
  assert.ok(count);
  assert.ok(select);
  assert.doesNotMatch(count.sql, /MAX\(version\)/, "an explicit history query must not silently fall back to latest");
  assert.match(count.sql, /facts\.passport_version = \$2/);
  assert.match(select.sql, /facts\.passport_version = \$2/);
  assert.match(select.sql, /facts\.subject_scope = \$3/);
  assert.match(select.sql, /LIMIT \$4 OFFSET \$5/);
  assert.deepEqual(select.params, ["passport-1", 2, "LOT", 10, 0]);
  assert.equal(fake.wasReleased(), true);
});

test("rejects an invalid historical passport version before querying PostgreSQL", async () => {
  const fake = fakePool();
  const store = new PostgresPropertyPassportStore(fake.pool);
  await assert.rejects(() => store.listNormalizedFacts("passport-1", { version: 0 }), /positive safe integer/i);
  assert.equal(fake.calls.length, 0);
});



test("detects an immutable version after the database commits but the client loses the COMMIT response", async () => {
  let committed = false;
  const passportCalls: string[] = [];
  const passportPool = {
    async connect() {
      return {
        async query(sql: string) {
          passportCalls.push(sql);
          if (sql === "COMMIT") {
            committed = true;
            throw new Error("connection lost after database commit");
          }
          return { rows: [] };
        },
        release() {},
      };
    },
  };
  const passportStore = new PostgresPropertyPassportStore(passportPool);
  await assert.rejects(
    () => passportStore.saveVersion({
      version,
      rawArtifacts: [{ artifactId: "artifact-1", content: bytes }],
    }),
    /connection lost after database commit/,
  );

  const researchPool = {
    async connect() {
      return {
        async query(sql: string, params?: unknown[]) {
          assert.match(sql, /SELECT 1 FROM property_passport_versions/);
          assert.deepEqual(params, ["passport-version-1"]);
          return { rows: committed ? [{ exists: 1 }] : [] };
        },
        release() {},
      };
    },
  };
  const researchStore = new PostgresPropertyResearchStore(researchPool);
  assert.equal(await researchStore.hasPassportVersion(version.id), true);
  assert.equal(passportCalls.filter((sql) => sql.includes("INSERT INTO property_passport_versions")).length, 1);
  assert.equal(committed, true);
});
