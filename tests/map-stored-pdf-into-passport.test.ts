import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import type { PropertyPassportDraft } from "../src/domain/property-passport.js";
import { mapStoredPdfIntoPassport } from "../src/application/property/map-stored-pdf-into-passport.js";

function makePdf(contentStream: string): Uint8Array {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${Buffer.byteLength(contentStream)} >>\nstream\n${contentStream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Uint8Array(Buffer.from(pdf, "ascii"));
}
const bytes = makePdf("BT /F1 18 Tf 72 720 Td (Voronezh) Tj ET");
const sha256 = createHash("sha256").update(bytes).digest("hex");
const uploadedAt = "2026-12-20T11:00:00.000Z";
const passport: PropertyPassportDraft = {
  schemaVersion: "1.0", passportId: "passport-pdf-map", createdAt: uploadedAt,
  complex: { id: "complex-1", name: "ЖК Пример", city: "Воронеж" }, buildings: [], lots: [],
  sources: [{ id: "source-1", kind: "OPERATOR", authority: "OPERATOR_CONFIRMATION", evidenceClass: "A", title: "Документ менеджера", accessStatus: "ALLOWED", registeredAt: uploadedAt }],
  artifacts: [{ id: "artifact-1", sourceId: "source-1", storageRef: "artifact:artifact-1", mediaType: "application/pdf", sha256, byteSize: bytes.byteLength, capturedAt: uploadedAt }],
  evidence: [], facts: [], media: [],
};

test("maps an already stored PDF into a new passport version without duplicating its binary", async () => {
  let saved: { version: { version: number }; rawArtifacts: readonly unknown[] } | undefined;
  const store = {
    async getUploadArtifact() {
      return { artifactId: "artifact-1", passportId: passport.passportId, sourceId: "source-1", fileName: "complex.pdf", mediaType: "application/pdf", byteSize: bytes.byteLength, sha256, uploadedBy: "operator", uploadedAt, content: Buffer.from(bytes) };
    },
    async saveVersion(input: { version: { version: number }; rawArtifacts: readonly unknown[] }) {
      saved = input;
      return { versionId: "version-2", passportId: passport.passportId, version: 2, artifactCount: 0, validation: { status: "NEEDS_REVIEW" as const, issues: [] } };
    },
  };
  const result = await mapStoredPdfIntoPassport({
    passport, artifactId: "artifact-1", versionNumber: 2, uploadedBy: "operator",
    mappings: [{ locator: "page[1]/line[0]", fieldKey: "property.name", scope: "COMPLEX", subjectId: "complex-1" }],
    createdAt: "2026-12-20T12:00:00.000Z", createId: (kind) => kind + "-new",
  }, store);
  assert.equal(result.version.version, 2);
  assert.equal(result.mapping.factCandidates[0]?.status, "CANDIDATE");
  assert.equal(result.mapping.factCandidates[0]?.normalizedValue, "Voronezh");
  assert.equal(saved?.rawArtifacts.length, 0);
});
