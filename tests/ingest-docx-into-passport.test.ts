import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import type { PropertyPassportDraft } from "../src/domain/property-passport.js";
import { ingestDocxIntoPassport } from "../src/application/property/ingest-docx-into-passport.js";

const docx = Buffer.from(
  "UEsDBBQAAAAIABR6kl2KUntm+QAAADICAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbK2Ru07DMBSGd57C8lolDgwIoaYduIzAUB7gyD5JLHyTj1uat+ekgQyowMJo/5fvl73eHr0TB8xkY2jlZd1IgUFHY0PfytfdY3UjBRUIBlwM2MoRSW43F+vdmJAEhwO1cigl3SpFekAPVMeEgZUuZg+Fj7lXCfQb9KiumuZa6RgKhlKVqUNy2T12sHdFPBz5fl6S0ZEUd7NzgrUSUnJWQ2FdHYL5hqk+ETUnTx4abKIVG6Q6j5iknwlfwWd+nGwNihfI5Qk829R7zEaZqPeeo/XvPWeWxq6zGpf81JZy1EjEr+5dvSgebFj9OYTK6JD+f8bcu/DV6cs3H1BLAwQUAAAACAAUepJdP63++q8AAAAsAQAACwAAAF9yZWxzLy5yZWxzjc87DsIwDADQnVNE3mlaBoRQQxeE1BWVA0SJm1Y0H8Xh09uTgQEqBkb/nu26edqJ3THS6J2AqiiBoVNej84IuHSn9Q4YJem0nLxDATMSNIdVfcZJpjxDwxiIZcSRgCGlsOec1IBWUuEDulzpfbQy5TAaHqS6SoN8U5ZbHj8NWKCs1QJiqytg3RzwH9z3/ajw6NXNoks/diw6siyjwSTg4aPm+p0uMgs8n8O/njy8AFBLAwQUAAAACAAUepJddpVNI84AAABUAQAAHAAAAHdvcmQvX3JlbHMvZG9jdW1lbnQueG1sLnJlbHON0LFqAzEMBuC9T2G093ztEEKJk6UtBNIlpA8gbN2dE1s2shsub1/DUWhLh45C0qcfbXZzDOpKUnxiAw9dD4rYJud5NPB+er1fgyoV2WFITAZuVGC3vdscKWBtO2XyuaiGcDEw1ZqftC52ooilS5m4dYYkEWsrZdQZ7QVH0o99v9Ly3YBfqNo7A7J3B88XUKdbpv/4aRi8pedkPyJx/eOMnpokYUFRRqoLW5rr6EqhodLRjDEHWiJLOpOtX+NvybUkL3MlYQygW2z94xnbT1BLAwQUAAAACAAUepJdg3O6XgACAAACBAAAEQAAAHdvcmQvZG9jdW1lbnQueG1slVNNb9QwEL3zKyyfoU7CalmiTXoAAZVAqlTgnk28SUQSR7bpspxKhUCInjn0QNV/EJVW2m6hSPyCyT9i4mR3S9HycYlnxjPvPT/Hw81XeUZ2uVSpKDxqb1iU8CIUUVrEHn329MGtASVKB0UUZKLgHp1yRTf9G8OJG4nwZc4LTRChUO7Eo4nWpcuYChOeB2pDlLzAvbGQeaAxlTGbCBmVUoRcKSTIM+ZYVp/lQVrQDkb+C4wYj9OQ3+8EtCCSZ4HGQ6gkLRU1Ckcimpqg9JvPtjTLjp5mnEzc3SDz6CMeNEe1KfOHbNljPtqHI6jqN/AdLuu9ep/AJzgkcAxncAJn9R58qz/COcHtCpN5M64NiGyhVswLuGPsu4Q5QcxTHHoPM5dsPScwR8CqoYAKLohjOXcIfMFObPoFdeIm05LLLC1eEOmmkUflVvQYM3qV5XP9Fmb1O5g1aPVBJxM5Kziv96/LXCJeEa1Hmd8u25J10UOZRk0Y43pPZOgfXjgab1G2tsxWkwa2VRj61305XJ5/hg5VvztpKuGa6SO4wAv6gMc7rQ/WzzIj4E86bMfq/R93z7nZJ/D1x8nfaVsvDL/ioe7+xXjndWuZbd+1+hTjBOP+4PagtbWMnwQSq1qUWO/1rKZFpnGiV+lIaC3yVZ7x8WK3vYOOz2gwT6IJFq/X/wlQSwMEFAAAAAgAFHqSXX1JeTnCAAAAFAEAAA8AAAB3b3JkL3N0eWxlcy54bWxFjs1uwjAMx+97ish3SMsBTRUpt2lIHDhsD2C1XlspcaI4tPTtl4giTrb1+3/4dH44q2aKMnk2UO8rUMSd7yceDPz+fO0+QUlC7tF6JgMrCZzbj9PSSFoticp+lmYxMKYUGq2lG8mh7H0gzuzPR4cpn3HQi499iL4jkRzvrD5U1VE7nBjeiWpp0hpyU8CIQ8QwgtrQpTfwTVh+q6HNBkZX9DPaXP8EqgZdULjFMvw92YnpOtuXripcbwK9Jef61yrtP1BLAQIUAxQAAAAIABR6kl2KUntm+QAAADICAAATAAAAAAAAAAAAAACAAQAAAABbQ29udGVudF9UeXBlc10ueG1sUEsBAhQDFAAAAAgAFHqSXT+t/vqvAAAALAEAAAsAAAAAAAAAAAAAAIABKgEAAF9yZWxzLy5yZWxzUEsBAhQDFAAAAAgAFHqSXXaVTSPOAAAAVAEAABwAAAAAAAAAAAAAAIABAgIAAHdvcmQvX3JlbHMvZG9jdW1lbnQueG1sLnJlbHNQSwECFAMUAAAACAAUepJdg3O6XgACAAACBAAAEQAAAAAAAAAAAAAAgAEKAwAAd29yZC9kb2N1bWVudC54bWxQSwECFAMUAAAACAAUepJdfUl5OcIAAAAUAQAADwAAAAAAAAAAAAAAgAE5BQAAd29yZC9zdHlsZXMueG1sUEsFBgAAAAAFAAUAQAEAACgGAAAAAA==",
  "base64",
);

const passport: PropertyPassportDraft = {
  schemaVersion: "1.0",
  passportId: "passport-docx-1",
  createdAt: "2026-12-18T12:00:00.000Z",
  complex: { id: "complex-1", name: "ЖК Пример", city: "Воронеж" },
  buildings: [],
  lots: [],
  sources: [{
    id: "source-doc",
    kind: "OPERATOR",
    authority: "OPERATOR_CONFIRMATION",
    evidenceClass: "A",
    title: "Паспорт застройщика",
    accessStatus: "ALLOWED",
    registeredAt: "2026-12-18T12:00:00.000Z",
  }],
  artifacts: [],
  evidence: [],
  facts: [],
  media: [],
};

test("ingests DOCX into a new DRAFT version with immutable bytes and explicit CANDIDATE facts", async () => {
  let id = 0;
  let saved: Parameters<Parameters<typeof ingestDocxIntoPassport>[1]["saveVersion"]>[0] | undefined;
  const store = {
    async saveVersion(input: Parameters<Parameters<typeof ingestDocxIntoPassport>[1]["saveVersion"]>[0]) {
      saved = input;
      return {
        versionId: input.version.id,
        passportId: input.version.passportId,
        version: input.version.version,
        artifactCount: input.rawArtifacts.length,
        validation: { status: "NEEDS_REVIEW" as const, issues: [] },
      };
    },
  };
  const result = await ingestDocxIntoPassport({
    passport,
    sourceId: "source-doc",
    versionNumber: 1,
    fileName: "passport.docx",
    uploadedBy: "manager-1",
    bytes: docx,
    mappings: [{
      locator: "block[0]",
      fieldKey: "property.name",
      scope: "COMPLEX",
      subjectId: "complex-1",
    }],
    capturedAt: "2026-12-18T13:00:00.000Z",
    createId: (kind) => `${kind}-${++id}`,
  }, store);

  assert.equal(result.version.status, "DRAFT");
  assert.equal(result.passport.artifacts.length, 1);
  assert.equal(result.passport.artifacts[0]?.mediaType, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  assert.equal(result.passport.artifacts[0]?.storageRef, "artifact:artifact-1");
  assert.equal(result.passport.artifacts[0]?.sha256, createHash("sha256").update(docx).digest("hex"));
  assert.equal(result.mapping.factCandidates.length, 1);
  assert.equal(result.mapping.factCandidates[0]?.status, "CANDIDATE");
  assert.equal(result.mapping.factCandidates[0]?.factKey, "complex.name");
  assert.equal(saved?.rawArtifacts[0]?.fileName, "passport.docx");
  assert.equal(saved?.rawArtifacts[0]?.uploadedBy, "manager-1");
  assert.equal(saved?.rawArtifacts[0]?.content.byteLength, docx.byteLength);
});

test("rejects unregistered or unauthorized document sources and invalid subject mappings", async () => {
  const store = { async saveVersion() { throw new Error("must not save"); } };
  const base = {
    passport,
    sourceId: "source-doc",
    versionNumber: 1,
    fileName: "passport.docx",
    uploadedBy: "manager-1",
    bytes: docx,
    mappings: [] as const,
    capturedAt: "2026-12-18T13:00:00.000Z",
    createId: (kind: "artifact" | "version" | "evidence" | "fact") => kind,
  };
  await assert.rejects(() => ingestDocxIntoPassport({
    ...base,
    sourceId: "unknown-source",
  }, store), /registered OPERATOR source/i);
  await assert.rejects(() => ingestDocxIntoPassport({
    ...base,
    mappings: [{ locator: "block[0]", fieldKey: "property.name", scope: "LOT", subjectId: "missing-lot" }],
  }, store), /does not exist in scope LOT/i);
});

test("ingests RTF bytes as an immutable artifact and maps a CANDIDATE fact", async () => {
  const rtf = Buffer.from("{\\rtf1\\ansi ЖК Пример}", "utf8");
  let id = 0;
  let saved: Parameters<Parameters<typeof ingestDocxIntoPassport>[1]["saveVersion"]>[0] | undefined;
  const store = {
    async saveVersion(input: Parameters<Parameters<typeof ingestDocxIntoPassport>[1]["saveVersion"]>[0]) {
      saved = input;
      return {
        versionId: input.version.id,
        passportId: input.version.passportId,
        version: input.version.version,
        artifactCount: input.rawArtifacts.length,
        validation: { status: "NEEDS_REVIEW" as const, issues: [] },
      };
    },
  };
  const result = await ingestDocxIntoPassport({
    passport,
    sourceId: "source-doc",
    versionNumber: 1,
    fileName: "passport.rtf",
    uploadedBy: "manager-1",
    bytes: rtf,
    mappings: [{ locator: "paragraph[0]", fieldKey: "property.name", scope: "COMPLEX", subjectId: "complex-1" }],
    capturedAt: "2026-12-18T13:00:00.000Z",
    createId: (kind) => kind + "-" + (++id),
  }, store);

  assert.equal(result.passport.artifacts[0]?.mediaType, "application/rtf");
  assert.equal(result.passport.artifacts[0]?.sha256, createHash("sha256").update(rtf).digest("hex"));
  assert.equal(result.mapping.factCandidates[0]?.rawValue, "ЖК Пример");
  assert.equal(result.mapping.factCandidates[0]?.status, "CANDIDATE");
  assert.equal(saved?.rawArtifacts[0]?.fileName, "passport.rtf");
  assert.deepEqual(saved?.rawArtifacts[0]?.content, rtf);
});
