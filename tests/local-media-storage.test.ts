import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { LocalMediaStorage } from "../src/infrastructure/storage/local-media-storage.js";

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "content-studio-media-"));
  const storage = new LocalMediaStorage(root);
  const propertyId = randomUUID();
  const mediaId = randomUUID();
  return { root, storage, key: propertyId + "/" + mediaId + ".jpg" };
}

test("writes media atomically and reads exact bytes", async () => {
  const f = await fixture();
  try {
    const bytes = Buffer.from("image-bytes");
    await f.storage.write(f.key, bytes);
    assert.deepEqual(await f.storage.read(f.key), bytes);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("rejects traversal and non-canonical storage keys", async () => {
  const f = await fixture();
  try {
    await assert.rejects(f.storage.write("../outside.jpg", Buffer.from("x")), /Invalid media storage key/);
    await assert.rejects(f.storage.remove("property/../../outside.jpg"), /Invalid media storage key/);
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("reconciliation removes only old unreferenced files and reports missing references", async () => {
  const f = await fixture();
  const orphanKey = randomUUID() + "/" + randomUUID() + ".png";
  const recentKey = randomUUID() + "/" + randomUUID() + ".webp";
  const temporaryKey = randomUUID() + "/" + randomUUID() + ".jpg." + randomUUID() + ".tmp";
  const missingKey = randomUUID() + "/" + randomUUID() + ".jpg";
  try {
    await f.storage.write(f.key, Buffer.from("referenced"));
    await f.storage.write(orphanKey, Buffer.from("orphan"));
    await f.storage.write(recentKey, Buffer.from("recent"));
    const [temporaryProperty, temporaryName] = temporaryKey.split("/");
    const temporaryDir = join(f.root, temporaryProperty!);
    await mkdir(temporaryDir, { recursive: true });
    await writeFile(join(temporaryDir, temporaryName!), "partial");
    const old = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    const orphanPath = join(f.root, orphanKey);
    await utimes(orphanPath, old, old);
    await utimes(join(f.root, f.key), old, old);
    await utimes(join(f.root, temporaryKey), old, old);
    const report = await f.storage.reconcile(new Set([f.key, missingKey]), 24 * 60 * 60 * 1000);
    assert.deepEqual(report.deletedOrphans, [orphanKey]);
    assert.deepEqual(report.deletedTemporaryFiles, [temporaryKey]);
    assert.deepEqual(report.missingFiles, [missingKey]);
    assert.deepEqual(report.errors, []);
    assert.deepEqual(await f.storage.read(f.key), Buffer.from("referenced"));
    await assert.rejects(readFile(orphanPath));
    await assert.rejects(readFile(join(f.root, temporaryKey)));
    assert.deepEqual(await f.storage.read(recentKey), Buffer.from("recent"));
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("remove deletes a file but does not silently accept a missing file", async () => {
  const f = await fixture();
  try {
    await f.storage.write(f.key, Buffer.from("x"));
    await f.storage.remove(f.key);
    await assert.rejects(f.storage.remove(f.key), (error: NodeJS.ErrnoException) => error.code === "ENOENT");
  } finally { await rm(f.root, { recursive: true, force: true }); }
});

test("reconciliation includes passport and competitor media namespaces", async () => {
  const f = await fixture();
  const passportId = randomUUID();
  const competitorListingId = randomUUID();
  const galleryId = randomUUID();
  const competitorPhotoId = randomUUID();
  const orphanPassportId = randomUUID();
  const passportKey = "passports/" + passportId + ".docx";
  const competitorKey = "competitors/" + competitorListingId + "/" + galleryId + "/" + competitorPhotoId + ".jpg";
  const orphanPassportKey = "passports/" + orphanPassportId + ".pdf";
  const missingKey = "passports/" + randomUUID() + ".pdf";
  try {
    await mkdir(join(f.root, "passports"), { recursive: true });
    await writeFile(join(f.root, passportKey), "passport");
    await writeFile(join(f.root, orphanPassportKey), "orphan-passport");
    const competitorPath = join(f.root, "competitors", competitorListingId, galleryId);
    await mkdir(competitorPath, { recursive: true });
    await writeFile(join(competitorPath, competitorPhotoId + ".jpg"), "competitor-photo");
    const old = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
    await utimes(join(f.root, orphanPassportKey), old, old);
    const report = await f.storage.reconcile(new Set([passportKey, competitorKey, missingKey]), 24 * 60 * 60 * 1000);
    assert.ok(report.deletedOrphans.includes(orphanPassportKey));
    assert.ok(report.missingFiles.includes(missingKey));
    assert.deepEqual(report.errors, []);
    assert.equal(await readFile(join(f.root, passportKey), "utf8"), "passport");
    assert.equal(await readFile(join(f.root, competitorKey), "utf8"), "competitor-photo");
    await assert.rejects(readFile(join(f.root, orphanPassportKey)));
  } finally { await rm(f.root, { recursive: true, force: true }); }
});
