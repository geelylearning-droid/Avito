import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import pg from "pg";

const baseUrl = process.env.TEST_DATABASE_URL?.trim();

function dbUrl(base: string, name: string): string {
  const url = new URL(base); url.pathname = "/" + name; return url.toString();
}
async function freePort(): Promise<number> {
  const server = createServer();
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

test("photo upload requires an existing property before image analysis", { skip: !baseUrl, timeout: 60000 }, async () => {
  const parsed = new URL(baseUrl!);
  const baseDb = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  assert.match(baseDb, /test/i, "TEST_DATABASE_URL must point to a test database");
  assert.ok(["localhost", "127.0.0.1"].includes(parsed.hostname), "Integration test is restricted to localhost PostgreSQL");
  const database = "photo_upload_test_" + randomUUID().replace(/-/g, "");
  const databaseUrl = dbUrl(baseUrl!, database);
  const workDir = await mkdtemp(join(tmpdir(), "photo-upload-http-test-"));
  const admin = new pg.Pool({ connectionString: baseUrl!, max: 1 });
  let server: ReturnType<typeof spawn> | undefined;
  let output = "";
  try {
    await admin.query('CREATE DATABASE "' + database + '"');
    const setup = new pg.Pool({ connectionString: databaseUrl, max: 1 });
    try {
      await setup.query("CREATE TABLE properties (id uuid PRIMARY KEY)");
    } finally { await setup.end(); }

    const port = await freePort();
    server = spawn(process.execPath, ["--import", "tsx", "scripts/content-studio-server.ts"], {
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        CONTENT_STUDIO_MEDIA_DIR: join(workDir, "media"),
        CONTENT_STUDIO_HOST: "127.0.0.1",
        CONTENT_STUDIO_PORT: String(port),
        OPENAI_API_KEY: "test-key-not-used",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    server.stdout?.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
    server.stderr?.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
    const base = "http://127.0.0.1:" + port;
    await waitForServer(base, server);

    const photo = { name: "test.jpg", dataUrl: "data:image/jpeg;base64,AA==" };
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
    await admin.query("INSERT INTO \"" + database + "\".public.properties(id) VALUES ($1)", [propertyId]).catch(async () => {
      const db = new pg.Pool({ connectionString: databaseUrl, max: 1 });
      try { await db.query("INSERT INTO properties(id) VALUES ($1)", [propertyId]); } finally { await db.end(); }
    });
    const invalidImage = await fetch(base + "/api/photo-assess", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId, photos: [photo] }),
    });
    assert.equal(invalidImage.status, 400, await invalidImage.text());
  } catch (error) {
    if (server) throw new Error((error instanceof Error ? error.message : String(error)) + "\nServer output:\n" + output);
    throw error;
  } finally {
    server?.kill("SIGTERM");
    if (server) await new Promise<void>(resolve => {
      if (server!.exitCode !== null) return resolve();
      server!.once("exit", () => resolve());
      setTimeout(() => { server!.kill("SIGKILL"); resolve(); }, 3000);
    });
    await admin.query('DROP DATABASE IF EXISTS "' + database + '" WITH (FORCE)').catch(() => undefined);
    await admin.end();
    await rm(workDir, { recursive: true, force: true });
  }
});
