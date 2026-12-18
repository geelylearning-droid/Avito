import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import type { PropertyPassportVersion } from "../src/domain/property-passport.js";
import { PostgresPropertyPassportStore } from "../src/infrastructure/db/postgres-property-passport-store.js";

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

function fakePool(options: { failOnArtifact?: boolean; failOnUpload?: boolean } = {}) {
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
          return { rows: [] };
        },
        release() { released = true; },
      };
    },
  };
  return { pool, calls, wasReleased: () => released };
}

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
  assert.equal(fake.calls.at(-1)?.sql, "COMMIT");
  assert.match(fake.calls[1]?.sql ?? "", /INSERT INTO property_passport_versions/);
  assert.match(fake.calls[2]?.sql ?? "", /INSERT INTO property_source_artifacts/);
  assert.equal(fake.calls[2]?.params?.[8] instanceof Buffer, true);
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
