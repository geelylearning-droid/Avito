import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import type { PropertyPassportDraft } from "../src/domain/property-passport.js";
import { ingestPdfIntoPassport } from "../src/application/property/ingest-pdf-into-passport.js";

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
const pdf = makePdf("BT /F1 18 Tf 72 720 Td (Metropol Residential Complex) Tj ET");
const passport: PropertyPassportDraft = {
  schemaVersion: "1.0", passportId: "passport-pdf-1", createdAt: "2026-12-20T10:00:00.000Z",
  complex: { id: "complex-1", name: "ЖК Пример", city: "Воронеж" }, buildings: [], lots: [],
  sources: [{ id: "source-1", kind: "OPERATOR", authority: "OPERATOR_CONFIRMATION", evidenceClass: "A", title: "Документ менеджера", accessStatus: "ALLOWED", registeredAt: "2026-12-20T10:00:00.000Z" }],
  artifacts: [], evidence: [], facts: [], media: [],
};

test("ingests PDF bytes into passport and preserves SHA-256, page evidence and CANDIDATE status", async () => {
  let id = 0;
  let saved: { version: { version: number }; rawArtifacts: readonly { content: Uint8Array }[] } | undefined;
  const store = {
    async saveVersion(input: { version: { version: number }; rawArtifacts: readonly { content: Uint8Array }[] }) {
      saved = input;
      return { versionId: "version-1", passportId: passport.passportId, version: 1, artifactCount: input.rawArtifacts.length, validation: { status: "NEEDS_REVIEW" as const, issues: [] } };
    },
  };
  const result = await ingestPdfIntoPassport({
    passport, sourceId: "source-1", versionNumber: 1, fileName: "complex.pdf", uploadedBy: "operator",
    bytes: pdf, mappings: [{ locator: "page[1]/line[0]", fieldKey: "property.name", scope: "COMPLEX", subjectId: "complex-1" }],
    capturedAt: "2026-12-20T11:00:00.000Z", createId: (kind) => `${kind}-${++id}`,
  }, store);
  assert.equal(result.passport.artifacts[0]?.mediaType, "application/pdf");
  assert.equal(result.passport.artifacts[0]?.sha256, createHash("sha256").update(pdf).digest("hex"));
  assert.equal(result.mapping.factCandidates[0]?.status, "CANDIDATE");
  assert.equal(result.mapping.evidence[0]?.locator, "page[1]/line[0]");
  assert.equal(saved?.rawArtifacts[0]?.content.byteLength, pdf.byteLength);
});
