import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer as createNetServer } from "node:net";
import { createServer as createHttpServer } from "node:http";
import pg from "pg";

const baseUrl = process.env.TEST_DATABASE_URL?.trim();

function dbUrl(base: string, name: string): string {
  const url = new URL(base); url.pathname = "/" + name; return url.toString();
}
async function freePort(): Promise<number> {
  const server = createNetServer();
  await new Promise<void>((resolve, reject) => server.listen(0, "127.0.0.1", () => resolve()).once("error", reject));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not allocate test port");
  const port = address.port;
  await new Promise<void>(resolve => server.close(() => resolve()));
  return port;
}
async function waitForServer(url: string, child: ReturnType<typeof spawn>): Promise<void> {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error("Content Studio server exited before becoming ready");
    try { const response = await fetch(url + "/health"); if (response.ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error("Content Studio server did not become ready");
}

test("photo HTTP lifecycle persists, serves, reorders, covers, deletes and compensates failures", { skip: !baseUrl ? "TEST_DATABASE_URL is not configured" : false, timeout: 90000 }, async () => {
  const parsed = new URL(baseUrl!);
  const baseDb = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  assert.match(baseDb, /test/i, "TEST_DATABASE_URL must point to a test database");
  assert.ok(["localhost", "127.0.0.1"].includes(parsed.hostname), "Integration test is restricted to localhost PostgreSQL");
  const database = "photo_upload_test_" + randomUUID().replace(/-/g, "");
  const databaseUrl = dbUrl(baseUrl!, database);
  const workDir = await mkdtemp(join(tmpdir(), "photo-upload-http-test-"));
  const mediaDir = join(workDir, "media");
  const admin = new pg.Pool({ connectionString: baseUrl!, max: 1 });
  let server: ReturnType<typeof spawn> | undefined;
  let output = "";
  let visionShouldFail = false;
  const visionPort = await freePort();
  const vision = createHttpServer(async (req, res) => {
    if (req.url !== "/v1/responses" || req.method !== "POST") {
      res.writeHead(404).end(); return;
    }
    if (visionShouldFail) {
      res.writeHead(502, { "Content-Type": "application/json" }).end(JSON.stringify({ error: "synthetic analyzer failure" }));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
      output_text: JSON.stringify({
        qualityScore: 0.8, brightnessScore: 0.7, clutterScore: 0.2,
        attractivenessScore: 0.75, informationScore: 0.9, scene: "INTERIOR",
        hasTextOverlay: false, hasWatermark: false, width: 640, height: 480,
        visualFeedback: "Synthetic test assessment",
      }),
    }));
  });
  await new Promise<void>((resolve, reject) => vision.listen(visionPort, "127.0.0.1", () => resolve()).once("error", reject));

  try {
    await admin.query('CREATE DATABASE "' + database + '"');
    const setup = new pg.Pool({ connectionString: databaseUrl, max: 1 });
    try {
      await setup.query("CREATE TABLE properties (id uuid PRIMARY KEY)");
      await setup.query(`CREATE TABLE listing_media (
        id uuid PRIMARY KEY, listing_id uuid, position integer NOT NULL, kind text NOT NULL,
        width integer, height integer, quality_score double precision, brightness_score double precision,
        clutter_score double precision, source_url text, captured_at timestamptz NOT NULL
      )`);
      for (const migration of ["0012_media_semantics.sql", "0013_media_analysis_state.sql", "0014_media_visual_feedback.sql", "0055_listing_media_storage.sql", "0056_listing_media_cover.sql"]) {
        await setup.query(await readFile(join(process.cwd(), "migrations", migration), "utf8"));
      }
    } finally { await setup.end(); }

    const port = await freePort();
    server = spawn(process.execPath, ["--import", "tsx", "scripts/content-studio-server.ts"], {
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        CONTENT_STUDIO_MEDIA_DIR: mediaDir,
        CONTENT_STUDIO_HOST: "127.0.0.1",
        CONTENT_STUDIO_PORT: String(port),
        OPENAI_API_KEY: "synthetic-test-key",
        OPENAI_API_BASE_URL: "http://127.0.0.1:" + visionPort,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    server.stdout?.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
    server.stderr?.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
    const base = "http://127.0.0.1:" + port;
    await waitForServer(base, server);

    const photoBytes = Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x01, 0x02]);
    const photo = { name: "test.jpg", dataUrl: "data:image/jpeg;base64," + photoBytes.toString("base64") };
    const missing = await fetch(base + "/api/photo-assess", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ photos: [photo] }),
    });
    assert.equal(missing.status, 400, await missing.text());
    const malformed = await fetch(base + "/api/photo-assess", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId: "not-a-uuid", photos: [photo] }),
    });
    assert.equal(malformed.status, 400, await malformed.text());
    const unknown = await fetch(base + "/api/photo-assess", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId: randomUUID(), photos: [photo] }),
    });
    assert.equal(unknown.status, 404, await unknown.text());

    const propertyId = randomUUID();
    const otherPropertyId = randomUUID();
    const db = new pg.Pool({ connectionString: databaseUrl, max: 1 });
    try { await db.query("INSERT INTO properties(id) VALUES ($1),($2)", [propertyId, otherPropertyId]); }
    finally { await db.end(); }

    const invalidImage = await fetch(base + "/api/photo-assess", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId, photos: [{ ...photo, dataUrl: "data:image/jpeg;base64,AA==" }] }),
    });
    assert.equal(invalidImage.status, 400, await invalidImage.text());

    const tooManyPhotos = await fetch(base + "/api/photo-assess", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId, photos: Array.from({ length: 9 }, () => photo) }),
    });
    assert.equal(tooManyPhotos.status, 400, "upload must reject more than eight photos");

    const upload = async (name: string) => {
      const response = await fetch(base + "/api/photo-assess", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ propertyId, photos: [{ ...photo, name }] }),
      });
      const body = await response.json() as { assessments?: Array<{ mediaId: string }>; error?: string };
      assert.equal(response.status, 200, body.error);
      assert.equal(body.assessments?.length, 1);
      return body.assessments![0]!.mediaId;
    };
    const firstId = await upload("first.jpg");
    const secondId = await upload("second.jpg");

    const galleryResponse = await fetch(base + "/api/photo-library?propertyId=" + propertyId);
    assert.equal(galleryResponse.status, 200);
    const gallery = await galleryResponse.json() as { photos: Array<{ id: string; position: number; is_cover: boolean; url: string }> };
    assert.deepEqual(gallery.photos.map(item => item.id), [firstId, secondId]);
    assert.deepEqual(gallery.photos.map(item => item.position), [1, 2]);

    const otherGalleryResponse = await fetch(base + "/api/photo-library?propertyId=" + otherPropertyId);
    assert.equal(otherGalleryResponse.status, 200);
    const otherGallery = await otherGalleryResponse.json() as { photos: Array<{ id: string }> };
    assert.deepEqual(otherGallery.photos, [], "gallery reads must not expose another property's photos");
    const storedPhoto = await fetch(base + gallery.photos[0]!.url);
    assert.equal(storedPhoto.status, 200);
    assert.equal(storedPhoto.headers.get("content-type"), "image/jpeg");
    assert.deepEqual(Buffer.from(await storedPhoto.arrayBuffer()), photoBytes);

    const reorder = await fetch(base + "/api/photo-reorder", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId, photoIds: [secondId, firstId] }),
    });
    assert.equal(reorder.status, 200, await reorder.text());
    const crossPropertyReorder = await fetch(base + "/api/photo-reorder", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId: otherPropertyId, photoIds: [secondId, firstId] }),
    });
    assert.equal(crossPropertyReorder.status, 400, await crossPropertyReorder.text());

    const cover = await fetch(base + "/api/photo-cover", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId, photoId: secondId }),
    });
    assert.equal(cover.status, 200, await cover.text());
    const dbCheck = new pg.Pool({ connectionString: databaseUrl, max: 1 });
    try {
      const rows = await dbCheck.query("SELECT id,position,is_cover FROM listing_media WHERE property_id=$1 ORDER BY position", [propertyId]);
      assert.deepEqual(rows.rows.map(row => row.id), [secondId, firstId]);
      assert.equal(rows.rows.filter(row => row.is_cover).length, 1);
      assert.equal(rows.rows.find(row => row.is_cover)?.id, secondId);
    } finally { await dbCheck.end(); }

    const deleteResponse = await fetch(base + "/api/photo-delete", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId, photoId: secondId }),
    });
    assert.equal(deleteResponse.status, 200, await deleteResponse.text());
    const afterDelete = await fetch(base + "/api/photo-library?propertyId=" + propertyId);
    const afterDeleteBody = await afterDelete.json() as { photos: Array<{ id: string }> };
    assert.deepEqual(afterDeleteBody.photos.map(item => item.id), [firstId]);
    const deletedFile = await fetch(base + "/api/photo-file/" + secondId);
    assert.equal(deletedFile.status, 404);

    const beforeAnalyzerFailure = await readdir(join(mediaDir, propertyId));
    visionShouldFail = true;
    const analyzerFailure = await fetch(base + "/api/photo-assess", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId, photos: [photo] }),
    });
    assert.equal(analyzerFailure.status, 400);
    visionShouldFail = false;
    assert.deepEqual(await readdir(join(mediaDir, propertyId)), beforeAnalyzerFailure, "analyzer failure must not persist a media file");

    const rollbackDb = new pg.Pool({ connectionString: databaseUrl, max: 1 });
    try {
      await rollbackDb.query(`CREATE FUNCTION reject_photo_insert() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic database failure'; END $$`);
      await rollbackDb.query("CREATE TRIGGER reject_photo_insert BEFORE INSERT ON listing_media FOR EACH ROW EXECUTE FUNCTION reject_photo_insert()");
    } finally { await rollbackDb.end(); }
    const beforeRollback = await readdir(join(mediaDir, propertyId));
    const rollbackResponse = await fetch(base + "/api/photo-assess", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId, photos: [photo] }),
    });
    assert.equal(rollbackResponse.status, 400);
    assert.deepEqual(await readdir(join(mediaDir, propertyId)), beforeRollback, "database rollback must compensate persisted files");
    const finalDb = new pg.Pool({ connectionString: databaseUrl, max: 1 });
    try {
      const count = await finalDb.query("SELECT count(*)::int AS count FROM listing_media WHERE property_id=$1", [propertyId]);
      assert.equal(count.rows[0]?.count, 1, "failed DB transaction must not leave a media row");
    } finally { await finalDb.end(); }
  } catch (error) {
    if (server) throw new Error((error instanceof Error ? error.message : String(error)) + "\\nServer output:\\n" + output);
    throw error;
  } finally {
    server?.kill("SIGTERM");
    if (server) await new Promise<void>(resolve => {
      if (server!.exitCode !== null) return resolve();
      server!.once("exit", () => resolve());
      setTimeout(() => { server!.kill("SIGKILL"); resolve(); }, 3000);
    });
    await new Promise<void>(resolve => vision.close(() => resolve()));
    await admin.query('DROP DATABASE IF EXISTS "' + database + '" WITH (FORCE)').catch(() => undefined);
    await admin.end();
    await rm(workDir, { recursive: true, force: true });
  }
});
