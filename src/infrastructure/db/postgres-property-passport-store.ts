import { createHash } from "node:crypto";
import {
  validatePropertyPassportVersion,
  type PropertyPassportVersion,
  type PassportSourceArtifact,
} from "../../domain/property-passport.js";

interface QueryResult {
  rows: Array<Record<string, unknown>>;
  rowCount?: number | null;
}

interface DbClient {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  release(): void;
}

interface DbPool {
  connect(): Promise<DbClient>;
}

export interface RawPassportArtifactContent {
  artifactId: string;
  content: Uint8Array;
  fileName?: string;
  uploadedBy?: string;
}

export interface SavePropertyPassportVersionInput {
  version: PropertyPassportVersion;
  rawArtifacts: readonly RawPassportArtifactContent[];
}

export interface SavePropertyPassportVersionResult {
  versionId: string;
  passportId: string;
  version: number;
  artifactCount: number;
  validation: ReturnType<typeof validatePropertyPassportVersion>;
}

export interface StoredPassportUploadArtifact {
  artifactId: string;
  passportId: string;
  sourceId: string;
  fileName: string;
  mediaType: string;
  byteSize: number;
  sha256: string;
  uploadedBy: string;
  uploadedAt: string;
  content: Buffer;
}

export interface PassportVersionSummary {
  id: string;
  passportId: string;
  version: number;
  status: "DRAFT" | "APPROVED" | "SUPERSEDED";
  createdAt: string;
  createdBy: string;
}

async function persistNormalizedPassportProjection(
  client: DbClient,
  version: PropertyPassportVersion,
): Promise<void> {
  const snapshot = version.snapshot;
  const passportId = version.passportId;
  const passportVersion = version.version;

  const subjects = [
    {
      scope: "COMPLEX", id: snapshot.complex.id, parentScope: null, parentId: null,
      name: snapshot.complex.name, city: snapshot.complex.city, unitReference: null,
    },
    ...snapshot.buildings.map((item) => ({
      scope: "BUILDING", id: item.id, parentScope: "COMPLEX", parentId: item.complexId,
      name: item.name, city: null, unitReference: null,
    })),
    ...snapshot.lots.map((item) => ({
      scope: "LOT", id: item.id, parentScope: "BUILDING", parentId: item.buildingId,
      name: item.unitReference, city: null, unitReference: item.unitReference,
    })),
  ];
  for (const subject of subjects) {
    await client.query(
      `INSERT INTO property_passport_subjects
        (passport_id, passport_version, subject_scope, subject_id, parent_scope, parent_subject_id, display_name, city, unit_reference)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [passportId, passportVersion, subject.scope, subject.id, subject.parentScope, subject.parentId,
        subject.name, subject.city, subject.unitReference],
    );
  }

  for (const source of snapshot.sources) {
    await client.query(
      `INSERT INTO property_passport_sources
        (passport_id, passport_version, source_id, kind, authority, evidence_class, title, url, access_status, registered_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [passportId, passportVersion, source.id, source.kind, source.authority, source.evidenceClass,
        source.title, source.url ?? null, source.accessStatus, source.registeredAt],
    );
  }

  for (const artifact of snapshot.artifacts) {
    await client.query(
      `INSERT INTO property_passport_artifacts
        (passport_id, passport_version, artifact_id, source_id, url, storage_ref, media_type, sha256, byte_size, captured_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [passportId, passportVersion, artifact.id, artifact.sourceId, artifact.url ?? null,
        artifact.storageRef ?? null, artifact.mediaType, artifact.sha256.toLowerCase(), artifact.byteSize, artifact.capturedAt],
    );
  }

  for (const evidence of snapshot.evidence) {
    await client.query(
      `INSERT INTO property_passport_evidence
        (passport_id, passport_version, evidence_id, source_id, artifact_id, locator_kind, locator, excerpt)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [passportId, passportVersion, evidence.id, evidence.sourceId, evidence.artifactId ?? null,
        evidence.locatorKind, evidence.locator, evidence.excerpt ?? null],
    );
  }

  for (const fact of snapshot.facts) {
    await client.query(
      `INSERT INTO property_passport_facts
        (passport_id, passport_version, fact_id, fact_key, subject_scope, subject_id, raw_value, normalized_value, unit,
         source_id, evidence_id, status, extraction_method, confidence, observed_at, effective_at, reviewed_by,
         reviewed_at, checked_at, checked_by, check_evidence_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
      [passportId, passportVersion, fact.id, fact.factKey, fact.scope, fact.subjectId,
        fact.rawValue === undefined ? null : JSON.stringify(fact.rawValue),
        fact.normalizedValue === undefined ? null : JSON.stringify(fact.normalizedValue),
        fact.unit ?? null, fact.sourceId, fact.evidenceId, fact.status, fact.extractionMethod,
        fact.confidence, fact.observedAt, fact.effectiveAt ?? null, fact.reviewedBy ?? null,
        fact.reviewedAt ?? null, fact.checkedAt ?? null, fact.checkedBy ?? null, fact.checkEvidenceId ?? null],
    );
  }

  for (const relation of snapshot.applicability ?? []) {
    await client.query(
      `INSERT INTO property_passport_applicability
        (passport_id, passport_version, applicability_id, fact_id, target_scope, evidence_id, rationale,
         reviewed_by, reviewed_at, effective_at, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [passportId, passportVersion, relation.id, relation.factId, relation.targetScope, relation.evidenceId,
        relation.rationale, relation.reviewedBy, relation.reviewedAt, relation.effectiveAt ?? null, relation.expiresAt ?? null],
    );
    for (const targetSubjectId of relation.targetSubjectIds) {
      await client.query(
        `INSERT INTO property_passport_applicability_targets
          (passport_id, passport_version, applicability_id, target_scope, target_subject_id)
         VALUES ($1,$2,$3,$4,$5)`,
        [passportId, passportVersion, relation.id, relation.targetScope, targetSubjectId],
      );
    }
  }

  for (const media of snapshot.media) {
    await client.query(
      `INSERT INTO property_passport_media
        (passport_id, passport_version, media_id, subject_scope, subject_id, kind, source_id, artifact_id,
         rights_status, captured_at, display_label)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [passportId, passportVersion, media.id, media.subjectScope, media.subjectId, media.kind, media.sourceId,
        media.artifactId ?? null, media.rightsStatus, media.capturedAt ?? null, media.displayLabel ?? null],
    );
  }
}

/**
 * Append-only PostgreSQL storage for a validated passport snapshot and its raw
 * public HTML evidence. Database schema changes are applied only by migrations.
 */
export class PostgresPropertyPassportStore {
  constructor(private readonly pool: DbPool) {}

  async listVersions(passportId: string): Promise<PassportVersionSummary[]> {
    const client = await this.pool.connect();
    try {
      const result = await client.query(
        "SELECT version_id, passport_id, version, status, created_at, created_by FROM property_passport_versions WHERE passport_id=$1 ORDER BY version DESC",
        [passportId],
      );
      return result.rows.map((row) => ({
        id: String(row.version_id),
        passportId: String(row.passport_id),
        version: Number(row.version),
        status: String(row.status) as PassportVersionSummary["status"],
        createdAt: new Date(String(row.created_at)).toISOString(),
        createdBy: String(row.created_by),
      }));
    } finally {
      client.release();
    }
  }

  async getLatestVersion(passportId: string): Promise<PropertyPassportVersion | undefined> {
    const client = await this.pool.connect();
    try {
      const result = await client.query(
        "SELECT version_id, passport_id, version, status, snapshot, created_at, created_by, approved_by, approved_at FROM property_passport_versions WHERE passport_id=$1 ORDER BY version DESC LIMIT 1",
        [passportId],
      );
      const row = result.rows[0];
      if (!row) return undefined;
      const snapshot = typeof row.snapshot === "string" ? JSON.parse(row.snapshot) : row.snapshot;
      return {
        id: String(row.version_id),
        passportId: String(row.passport_id),
        version: Number(row.version),
        status: String(row.status) as PropertyPassportVersion["status"],
        snapshot: snapshot as PropertyPassportVersion["snapshot"],
        createdAt: new Date(String(row.created_at)).toISOString(),
        createdBy: String(row.created_by),
        ...(row.approved_by ? { approvedBy: String(row.approved_by) } : {}),
        ...(row.approved_at ? { approvedAt: new Date(String(row.approved_at)).toISOString() } : {}),
      };
    } finally {
      client.release();
    }
  }

  async getUploadArtifact(passportId: string, artifactId: string): Promise<StoredPassportUploadArtifact | undefined> {
    const client = await this.pool.connect();
    try {
      const result = await client.query(
        "SELECT artifact_id, passport_id, source_id, file_name, media_type, byte_size, sha256, content, uploaded_by, uploaded_at FROM property_passport_upload_artifacts WHERE passport_id=$1 AND artifact_id=$2",
        [passportId, artifactId],
      );
      const row = result.rows[0];
      if (!row) return undefined;
      const content = Buffer.isBuffer(row.content) ? row.content : Buffer.from(row.content as Uint8Array);
      const sha256 = createHash("sha256").update(content).digest("hex");
      if (content.byteLength !== Number(row.byte_size) || sha256 !== String(row.sha256).trim()) {
        throw new Error("Stored DOCX artifact failed its SHA-256 or byte-size integrity check.");
      }
      return {
        artifactId: String(row.artifact_id),
        passportId: String(row.passport_id),
        sourceId: String(row.source_id),
        fileName: String(row.file_name),
        mediaType: String(row.media_type),
        byteSize: content.byteLength,
        sha256,
        uploadedBy: String(row.uploaded_by),
        uploadedAt: new Date(String(row.uploaded_at)).toISOString(),
        content,
      };
    } finally {
      client.release();
    }
  }

  async saveVersion(input: SavePropertyPassportVersionInput): Promise<SavePropertyPassportVersionResult> {
    const { version, rawArtifacts } = input;
    const validation = validatePropertyPassportVersion(version);
    if (validation.status === "BLOCKED" ||
        (version.status !== "DRAFT" && validation.status !== "VALID")) {
      throw new Error("Cannot persist a passport version with blocking issues or an unreviewed approved snapshot.");
    }

    const metadata = new Map<string, PassportSourceArtifact>();
    for (const artifact of version.snapshot.artifacts) metadata.set(artifact.id, artifact);
    const seen = new Set<string>();
    const prepared = rawArtifacts.map((raw) => {
      if (!raw.artifactId.trim() || seen.has(raw.artifactId)) {
        throw new Error("Raw passport artifact IDs must be non-empty and unique.");
      }
      seen.add(raw.artifactId);
      const artifact = metadata.get(raw.artifactId);
      if (!artifact) throw new Error("Raw content must match an artifact in the passport snapshot.");

      const isHtml = ["text/html", "application/xhtml+xml"].includes(artifact.mediaType) &&
        !!artifact.url && !artifact.storageRef;
      const isDocx = artifact.mediaType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" &&
        !artifact.url && artifact.storageRef === `artifact:${artifact.id}`;
      const bytes = Buffer.from(raw.content);
      const maxBytes = isDocx ? 5 * 1024 * 1024 : 2 * 1024 * 1024;
      if ((!isHtml && !isDocx) ||
          createHash("sha256").update(bytes).digest("hex") !== artifact.sha256.toLowerCase() ||
          bytes.byteLength !== artifact.byteSize ||
          bytes.byteLength < 1 || bytes.byteLength > maxBytes) {
        throw new Error("Raw source artifact content does not match its passport metadata or configured limits.");
      }

      if (isDocx) {
        const fileName = (raw.fileName ?? "").replace(/[\\/]/g, "_")
          .replace(/[^\p{L}\p{N}._ -]/gu, "_").trim().slice(0, 255);
        const uploadedBy = raw.uploadedBy?.trim();
        if (!fileName || !fileName.toLowerCase().endsWith(".docx") ||
            !uploadedBy || uploadedBy.length > 160) {
          throw new Error("DOCX uploads require a safe .docx filename and an authenticated uploader ID.");
        }
        return { artifact, bytes, kind: "DOCX" as const, fileName, uploadedBy };
      }
      return { artifact, bytes, kind: "HTML" as const };
    });

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO property_passport_versions
          (version_id, passport_id, version, status, snapshot, created_at, created_by, approved_by, approved_at)
         VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9)`,
        [
          version.id,
          version.passportId,
          version.version,
          version.status,
          JSON.stringify(version.snapshot),
          version.createdAt,
          version.createdBy,
          version.approvedBy ?? null,
          version.approvedAt ?? null,
        ],
      );

      await persistNormalizedPassportProjection(client, version);

      const preparedById = new Map(prepared.map((item) => [item.artifact.id, item]));
      for (const artifact of version.snapshot.artifacts.filter((item) =>
        item.url && ["text/html", "application/xhtml+xml"].includes(item.mediaType))) {
        const item = preparedById.get(artifact.id);
        if (item) {
          if (item.kind !== "HTML") throw new Error("Public HTML artifact metadata does not match its upload content.");
          await client.query(
            `INSERT INTO property_source_artifacts
              (artifact_id, passport_id, passport_version, source_id, url, media_type, sha256, byte_size, content, captured_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
            [
              item.artifact.id,
              version.passportId,
              version.version,
              item.artifact.sourceId,
              item.artifact.url,
              item.artifact.mediaType,
              item.artifact.sha256.toLowerCase(),
              item.bytes.byteLength,
              item.bytes,
              item.artifact.capturedAt,
            ],
          );
          continue;
        }

        const existing = await client.query(
          "SELECT source_id, url, media_type, sha256, byte_size FROM property_source_artifacts WHERE artifact_id=$1 AND passport_id=$2",
          [artifact.id, version.passportId],
        );
        const stored = existing.rows[0];
        if (!stored ||
            String(stored.source_id) !== artifact.sourceId ||
            String(stored.url) !== artifact.url ||
            String(stored.media_type) !== artifact.mediaType ||
            String(stored.sha256).trim() !== artifact.sha256.toLowerCase() ||
            Number(stored.byte_size) !== artifact.byteSize) {
          throw new Error(`HTML source artifact ${artifact.id} is missing from durable storage or its metadata does not match.`);
        }
      }

      for (const artifact of version.snapshot.artifacts.filter((item) =>
        item.mediaType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document")) {
        const item = preparedById.get(artifact.id);
        if (item) {
          if (item.kind !== "DOCX" || !artifact.storageRef) {
            throw new Error("DOCX artifact metadata does not match its upload content.");
          }
          await client.query(
            `INSERT INTO property_passport_upload_artifacts
              (artifact_id, passport_id, passport_version, source_id, file_name, media_type, sha256, byte_size, content, uploaded_by, uploaded_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
            [
              item.artifact.id,
              version.passportId,
              version.version,
              item.artifact.sourceId,
              item.fileName,
              item.artifact.mediaType,
              item.artifact.sha256.toLowerCase(),
              item.bytes.byteLength,
              item.bytes,
              item.uploadedBy,
              item.artifact.capturedAt,
            ],
          );
          continue;
        }

        const existing = await client.query(
          "SELECT source_id, media_type, sha256, byte_size FROM property_passport_upload_artifacts WHERE artifact_id=$1 AND passport_id=$2",
          [artifact.id, version.passportId],
        );
        const stored = existing.rows[0];
        if (!stored ||
            String(stored.source_id) !== artifact.sourceId ||
            String(stored.media_type) !== artifact.mediaType ||
            String(stored.sha256).trim() !== artifact.sha256.toLowerCase() ||
            Number(stored.byte_size) !== artifact.byteSize ||
            artifact.storageRef !== `artifact:${artifact.id}`) {
          throw new Error(`DOCX upload artifact ${artifact.id} is missing from durable storage or its metadata does not match.`);
        }
      }

      await client.query("COMMIT");
      return {
        versionId: version.id,
        passportId: version.passportId,
        version: version.version,
        artifactCount: prepared.length,
        validation,
      };
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Preserve the original transaction error.
      }
      throw error;
    } finally {
      client.release();
    }
  }
}
