import assert from "node:assert/strict";
import test from "node:test";
import { extractEditableDocument } from "../src/integrations/property-collector/editable-document-extractor.js";
import { inspectDocxZip } from "../src/integrations/property-collector/docx-zip-guard.js";

const fixture = Buffer.from(
  "UEsDBBQAAAAIABR6kl2KUntm+QAAADICAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbK2Ru07DMBSGd57C8lolDgwIoaYduIzAUB7gyD5JLHyTj1uat+ekgQyowMJo/5fvl73eHr0TB8xkY2jlZd1IgUFHY0PfytfdY3UjBRUIBlwM2MoRSW43F+vdmJAEhwO1cigl3SpFekAPVMeEgZUuZg+Fj7lXCfQb9KiumuZa6RgKhlKVqUNy2T12sHdFPBz5fl6S0ZEUd7NzgrUSUnJWQ2FdHYL5hqk+ETUnTx4abKIVG6Q6j5iknwlfwWd+nGwNihfI5Qk829R7zEaZqPeeo/XvPWeWxq6zGpf81JZy1EjEr+5dvSgebFj9OYTK6JD+f8bcu/DV6cs3H1BLAwQUAAAACAAUepJdP63++q8AAAAsAQAACwAAAF9yZWxzLy5yZWxzjc87DsIwDADQnVNE3mlaBoRQQxeE1BWVA0SJm1Y0H8Xh09uTgQEqBkb/nu26edqJ3THS6J2AqiiBoVNej84IuHSn9Q4YJem0nLxDATMSNIdVfcZJpjxDwxiIZcSRgCGlsOec1IBWUuEDulzpfbQy5TAaHqS6SoN8U5ZbHj8NWKCs1QJiqytg3RzwH9z3/ajw6NXNoks/diw6siyjwSTg4aPm+p0uMgs8n8O/njy8AFBLAwQUAAAACAAUepJddpVNI84AAABUAQAAHAAAAHdvcmQvX3JlbHMvZG9jdW1lbnQueG1sLnJlbHON0LFqAzEMBuC9T2G093ztEEKJk6UtBNIlpA8gbN2dE1s2shsub1/DUWhLh45C0qcfbXZzDOpKUnxiAw9dD4rYJud5NPB+er1fgyoV2WFITAZuVGC3vdscKWBtO2XyuaiGcDEw1ZqftC52ooilS5m4dYYkEWsrZdQZ7QVH0o99v9Ly3YBfqNo7A7J3B88XUKdbpv/4aRi8pedkPyJx/eOMnpokYUFRRqoLW5rr6EqhodLRjDEHWiJLOpOtX+NvybUkL3MlYQygW2z94xnbT1BLAwQUAAAACAAUepJdg3O6XgACAAACBAAAEQAAAHdvcmQvZG9jdW1lbnQueG1slVNNb9QwEL3zKyyfoU7CalmiTXoAAZVAqlTgnk28SUQSR7bpspxKhUCInjn0QNV/EJVW2m6hSPyCyT9i4mR3S9HycYlnxjPvPT/Hw81XeUZ2uVSpKDxqb1iU8CIUUVrEHn329MGtASVKB0UUZKLgHp1yRTf9G8OJG4nwZc4LTRChUO7Eo4nWpcuYChOeB2pDlLzAvbGQeaAxlTGbCBmVUoRcKSTIM+ZYVp/lQVrQDkb+C4wYj9OQ3+8EtCCSZ4HGQ6gkLRU1Ckcimpqg9JvPtjTLjp5mnEzc3SDz6CMeNEe1KfOHbNljPtqHI6jqN/AdLuu9ep/AJzgkcAxncAJn9R58qz/COcHtCpN5M64NiGyhVswLuGPsu4Q5QcxTHHoPM5dsPScwR8CqoYAKLohjOXcIfMFObPoFdeIm05LLLC1eEOmmkUflVvQYM3qV5XP9Fmb1O5g1aPVBJxM5Kziv96/LXCJeEa1Hmd8u25J10UOZRk0Y43pPZOgfXjgab1G2tsxWkwa2VRj61305XJ5/hg5VvztpKuGa6SO4wAv6gMc7rQ/WzzIj4E86bMfq/R93z7nZJ/D1x8nfaVsvDL/ioe7+xXjndWuZbd+1+hTjBOP+4PagtbWMnwQSq1qUWO/1rKZFpnGiV+lIaC3yVZ7x8WK3vYOOz2gwT6IJFq/X/wlQSwMEFAAAAAgAFHqSXX1JeTnCAAAAFAEAAA8AAAB3b3JkL3N0eWxlcy54bWxFjs1uwjAMx+97ish3SMsBTRUpt2lIHDhsD2C1XlspcaI4tPTtl4giTrb1+3/4dH44q2aKMnk2UO8rUMSd7yceDPz+fO0+QUlC7tF6JgMrCZzbj9PSSFoticp+lmYxMKYUGq2lG8mh7H0gzuzPR4cpn3HQi499iL4jkRzvrD5U1VE7nBjeiWpp0hpyU8CIQ8QwgtrQpTfwTVh+q6HNBkZX9DPaXP8EqgZdULjFMvw92YnpOtuXripcbwK9Jef61yrtP1BLAQIUAxQAAAAIABR6kl2KUntm+QAAADICAAATAAAAAAAAAAAAAACAAQAAAABbQ29udGVudF9UeXBlc10ueG1sUEsBAhQDFAAAAAgAFHqSXT+t/vqvAAAALAEAAAsAAAAAAAAAAAAAAIABKgEAAF9yZWxzLy5yZWxzUEsBAhQDFAAAAAgAFHqSXXaVTSPOAAAAVAEAABwAAAAAAAAAAAAAAIABAgIAAHdvcmQvX3JlbHMvZG9jdW1lbnQueG1sLnJlbHNQSwECFAMUAAAACAAUepJdg3O6XgACAAACBAAAEQAAAAAAAAAAAAAAgAEKAwAAd29yZC9kb2N1bWVudC54bWxQSwECFAMUAAAACAAUepJdfUl5OcIAAAAUAQAADwAAAAAAAAAAAAAAgAE5BQAAd29yZC9zdHlsZXMueG1sUEsFBgAAAAAFAAUAQAEAACgGAAAAAA==",
  "base64",
);

let id = 0;
const input = (bytes: Uint8Array) => ({
  artifactId: "docx-artifact-1",
  sourceId: "source-1",
  fileName: "passport-zhk.docx",
  uploadedBy: "manager-1",
  capturedAt: "2026-12-18T12:00:00.000Z",
  storageRef: "artifact:docx-artifact-1",
  bytes,
  createId: (_kind: "evidence") => `evidence-${++id}`,
});

test("preflights the DOCX ZIP and extracts ordered headings, paragraphs, table cells and safe links", async () => {
  const inspected = inspectDocxZip(fixture);
  assert.equal(inspected.entryCount, 5);
  assert.ok(inspected.uncompressedBytes > 0);

  const result = await extractEditableDocument(input(fixture));
  assert.equal(result.status, "EXTRACTED");
  assert.equal(result.artifact.mediaType, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  assert.equal(result.upload.fileName, "passport-zhk.docx");
  assert.equal(result.upload.uploadedBy, "manager-1");
  assert.equal(result.blocks[0]?.type, "HEADING");
  assert.match(result.blocks[0]?.text ?? "", /Паспорт ЖК Северный парк/);
  assert.ok(result.blocks.some((block) => block.type === "PARAGRAPH" && block.text?.includes("IV квартал 2027")));
  assert.ok(result.blocks.some((block) => block.type === "HYPERLINK" && block.target === "https://developer.example.org/project"));
  const table = result.blocks.find((block) => block.type === "TABLE");
  assert.ok(table);
  assert.ok(table.cells?.some((cell) => cell.text === "42,6 м²" && cell.locator === "table:0/row:1/cell:1"));
  assert.ok(result.evidence.some((item) => item.locatorKind === "TABLE_CELL" && item.locator === "table:0/row:1/cell:1"));
  assert.equal(result.rawArtifact.content.byteLength, fixture.byteLength);
});

test("rejects malformed or non-DOCX ZIP data before starting a parser worker", async () => {
  const result = await extractEditableDocument(input(Buffer.from("not a zip")));
  assert.equal(result.status, "REJECTED");
  assert.equal(result.issues[0]?.code, "INVALID_DOCX_ARCHIVE");
});

test("rejects DOCX archives above the configured compressed input limit", async () => {
  const result = await extractEditableDocument({ ...input(fixture), maxBytes: 100 });
  assert.equal(result.status, "REJECTED");
  assert.equal(result.issues[0]?.code, "FILE_SIZE_LIMIT");
});

test("terminates parser workers that exceed the execution deadline", async () => {
  const result = await extractEditableDocument({ ...input(fixture), timeoutMs: 1 });
  assert.equal(result.status, "REJECTED");
  assert.equal(result.issues[0]?.code, "PARSER_TIMEOUT");
});

test("keeps all extracted information as evidence and never creates verified property facts", async () => {
  const result = await extractEditableDocument(input(fixture));
  assert.equal(result.evidence.every((item) => item.artifactId === "docx-artifact-1"), true);
  assert.equal(result.blocks.every((block) => block.evidenceId !== undefined || block.type === "TABLE"), true);
});
