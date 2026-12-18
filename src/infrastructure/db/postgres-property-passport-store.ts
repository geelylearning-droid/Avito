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
  content: string;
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

/**
 * Append-only PostgreSQL storage for a validated passport snapshot and its raw
 * public HTML evidence. Database schema changes are applied only by migrations.
 */
export class PostgresPropertyPassportStore {
  constructor(private readonly pool: DbPool) {}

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
      if (!artifact || !artifact.url || artifact.storageRef) {
        throw new Error("Raw content must match a public URL artifact in the passport snapshot.");
      }
      const bytes = Buffer.from(raw.content, "utf8");
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      if (sha256 !== artifact.sha256.toLowerCase() ||
          bytes.byteLength !== artifact.byteSize ||
          bytes.byteLength < 1 || bytes.byteLength > 2 * 1024 * 1024 ||
          !["text/html", "application/xhtml+xml"].includes(artifact.mediaType)) {
        throw new Error("Raw source artifact content does not match its passport metadata or configured limits.");
      }
      return { artifact, bytes };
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

      const preparedById = new Map(prepared.map((item) => [item.artifact.id, item]));
      for (const artifact of version.snapshot.artifacts.filter((item) =>
        item.url && ["text/html", "application/xhtml+xml"].includes(item.mediaType))) {
        const item = preparedById.get(artifact.id);
        if (item) {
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
