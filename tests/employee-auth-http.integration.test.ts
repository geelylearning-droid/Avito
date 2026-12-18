import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { createServer } from "node:net";
import pg from "pg";
import { hashEmployeePassword } from "../src/application/auth/employee-auth-crypto.js";
import { PostgresEmployeeAuthStore } from "../src/infrastructure/db/postgres-employee-auth-store.js";
import { PostgresPropertyKnowledgeStore } from "../src/infrastructure/db/postgres-property-knowledge-store.js";

const baseUrl = process.env.TEST_DATABASE_URL?.trim();
function databaseUrl(base: string, database: string): string {
  const url = new URL(base); url.pathname = "/" + database; return url.toString();
}
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => server.listen(0, "127.0.0.1", resolve).once("error", reject));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Could not allocate a test port");
  const port = address.port;
  await new Promise<void>(resolve => server.close(() => resolve()));
  return port;
}
async function waitForServer(url: string, child: ReturnType<typeof spawn>): Promise<void> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error("Content Studio server exited before becoming ready");
    try { if ((await fetch(url + "/health")).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 150));
  }
  throw new Error("Content Studio server did not become ready");
}

test("employee login creates opaque session, exposes CSRF token and supports logout", {
  skip: !baseUrl,
  timeout: 120_000,
}, async () => {
  const parsed = new URL(baseUrl!);
  const baseDatabase = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  assert.match(baseDatabase, /test/i, "TEST_DATABASE_URL must point to a test database");
  assert.ok(["localhost", "127.0.0.1"].includes(parsed.hostname), "integration test is restricted to localhost PostgreSQL");

  const database = "employee_auth_http_" + randomUUID().replace(/-/g, "");
  const url = databaseUrl(baseUrl!, database);
  const admin = new pg.Pool({ connectionString: baseUrl!, max: 1 });
  let pool: pg.Pool | undefined;
  let child: ReturnType<typeof spawn> | undefined;
  let output = "";
  try {
    await admin.query('CREATE DATABASE "' + database + '"');
    pool = new pg.Pool({ connectionString: url, max: 2 });
    await pool.query("CREATE EXTENSION IF NOT EXISTS pgcrypto");
    await pool.query("CREATE TABLE properties (id uuid PRIMARY KEY, complex_name text, address text, rooms numeric, area_m2 numeric)");
    await pool.query(`CREATE TABLE content_versions (
      id uuid PRIMARY KEY, property_id uuid NOT NULL, listing_id uuid, title text NOT NULL,
      description text NOT NULL, audience text, selling_points jsonb NOT NULL DEFAULT '[]',
      claims jsonb NOT NULL DEFAULT '[]', generator jsonb, compliance_status text NOT NULL,
      created_at timestamptz NOT NULL, is_selected boolean NOT NULL DEFAULT false
    )`);
    await pool.query("CREATE TABLE source_records (id uuid PRIMARY KEY DEFAULT gen_random_uuid())");
    // The reviewer authorization test exercises the property-scoped photo-library
    // read route, so its isolated schema must include the same media tables/columns.
    for (const filename of [
      "0011_listing_media.sql",
      "0012_media_semantics.sql",
      "0013_media_analysis_state.sql",
      "0014_media_visual_feedback.sql",
      "0055_listing_media_storage.sql",
      "0056_listing_media_cover.sql",
      "0061_property_knowledge_profile.sql",
      "0062_property_fact_reviews.sql",
      "0063_content_studio_employee_auth.sql",
      "0068_bulk_publication_batches.sql",
      "0069_bulk_publication_mapping_templates.sql",
      "0070_bulk_publication_mapping_application.sql",
    ]) {
      await pool.query(await readFile(join(process.cwd(), "migrations", filename), "utf8"));
    }
    const password = "integration-admin-password-2026";
    const passwordHash = await hashEmployeePassword(password);
    const employeeStore = new PostgresEmployeeAuthStore(pool);
    const adminUser = await employeeStore.createInitialAdmin({
      login: "http.admin",
      displayName: "HTTP Admin",
      passwordHash,
    });
    const propertyId = randomUUID();
    await pool.query("INSERT INTO properties(id) VALUES ($1::uuid)", [propertyId]);
    const versionId = randomUUID();
    await pool.query(
      "INSERT INTO content_versions(id,property_id,title,description,compliance_status,created_at) VALUES($1::uuid,$2::uuid,'Исходный заголовок','Исходное описание','REVIEW',now())",
      [versionId, propertyId],
    );
    const knowledge = new PostgresPropertyKnowledgeStore(pool);
    await knowledge.ensureProfile(propertyId);
    const factId = await knowledge.createFact({
      propertyId,
      scope: "unit",
      fieldKey: "area",
      value: "47.15",
      normalizedValue: "47.15",
    });
    await knowledge.addEvidence({
      factId,
      sourceUrl: "https://evidence.example.test/property/area",
      excerpt: "Synthetic evidence: apartment area 47.15 m²",
      observedAt: new Date().toISOString(),
    });

    const port = await freePort();
    child = spawn(process.execPath, ["--import", "tsx", "scripts/content-studio-server.ts"], {
      env: {
        ...process.env,
        DATABASE_URL: url,
        CONTENT_STUDIO_HOST: "127.0.0.1",
        CONTENT_STUDIO_PORT: String(port),
        OPENAI_API_KEY: "",
        CONTENT_STUDIO_DISABLE_BULK_WORKERS: "1",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    child.stdout?.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
    child.stderr?.setEncoding("utf8").on("data", (chunk: string) => { output += chunk; });
    const origin = "http://127.0.0.1:" + port;
    await waitForServer(origin, child);

    const anonymous = await fetch(origin + "/api/auth/session");
    assert.equal(anonymous.status, 200);
    assert.equal((await anonymous.json() as { authenticated: boolean }).authenticated, false);

    const noOrigin = await fetch(origin + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login: "http.admin", password }),
    });
    assert.equal(noOrigin.status, 403, "login must reject requests without a same-origin Origin header");

    const invalid = await fetch(origin + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ login: "unknown.user", password }),
    });
    assert.equal(invalid.status, 401);
    const invalidBody = await invalid.json() as { error: string };

    const login = await fetch(origin + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ login: "HTTP.ADMIN", password }),
    });
    assert.equal(login.status, 200, await login.clone().text());
    const loginBody = await login.json() as { authenticated: boolean; csrfToken: string; user: { role: string } };
    assert.equal(loginBody.authenticated, true);
    assert.equal(loginBody.user.role, "admin");
    assert.match(loginBody.csrfToken, /^[A-Za-z0-9_-]{43}$/);

    const setCookie = login.headers.get("set-cookie") ?? "";
    const sessionToken = /cs_session=([^;,]+)/.exec(setCookie)?.[1];
    const csrfCookie = /cs_csrf=([^;,]+)/.exec(setCookie)?.[1];
    assert.ok(sessionToken, "login must set HttpOnly session cookie");
    assert.ok(csrfCookie, "login must set readable CSRF cookie");
    assert.equal(csrfCookie, loginBody.csrfToken);
    assert.match(setCookie, /cs_session=[^;,]+; Path=\/api; HttpOnly; SameSite=Strict/);
    const cookie = "cs_session=" + sessionToken + "; cs_csrf=" + csrfCookie;

    const bulkCsv = Buffer.from("source_id,address,price\nflat-001,Main Street 1,12000000\nflat-002,Main Street 2,13500000", "utf8");
    const bulkHeaders = {
      Cookie: cookie, Origin: origin, "X-CSRF-Token": loginBody.csrfToken,
      "X-File-Name": "inventory.csv", "X-Source-ID-Column": "source_id",
      "Idempotency-Key": "http-bulk-import-0001", "Content-Type": "text/csv",
    };
    const bulkWithoutCsrf = await fetch(origin + "/api/bulk-publication/batches/import", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "X-File-Name": "inventory.csv", "X-Source-ID-Column": "source_id", "Idempotency-Key": "http-bulk-import-0001", "Content-Type": "text/csv" },
      body: bulkCsv,
    });
    assert.equal(bulkWithoutCsrf.status, 403, "bulk upload must require CSRF");

    const bulkCreate = await fetch(origin + "/api/bulk-publication/batches/import", {
      method: "POST", headers: bulkHeaders, body: bulkCsv,
    });
    assert.equal(bulkCreate.status, 201, await bulkCreate.clone().text());
    const bulkCreated = await bulkCreate.json() as { batchId: string; created: boolean; totalItems: number; counts: { CREATE: number }; comparison: string };
    assert.equal(bulkCreated.created, true);
    assert.equal(bulkCreated.totalItems, 2);
    assert.equal(bulkCreated.counts.CREATE, 2);
    assert.equal(bulkCreated.comparison, "NOT_PERFORMED");

    const bulkRetry = await fetch(origin + "/api/bulk-publication/batches/import", {
      method: "POST", headers: bulkHeaders, body: bulkCsv,
    });
    assert.equal(bulkRetry.status, 200, await bulkRetry.clone().text());
    const bulkRetried = await bulkRetry.json() as { batchId: string; created: boolean };
    assert.equal(bulkRetried.batchId, bulkCreated.batchId);
    assert.equal(bulkRetried.created, false);

    const bulkList = await fetch(origin + "/api/bulk-publication/batches", { headers: { Cookie: cookie } });
    assert.equal(bulkList.status, 200);
    assert.equal((await bulkList.json() as { batches: Array<{ id: string }> }).batches[0]?.id, bulkCreated.batchId);

    const bulkDetail = await fetch(origin + "/api/bulk-publication/batches/" + bulkCreated.batchId + "?afterSequence=0&limit=100", {
      headers: { Cookie: cookie },
    });
    assert.equal(bulkDetail.status, 200, await bulkDetail.clone().text());
    const bulkDetailBody = await bulkDetail.json() as { batch: { status: string }; items: Array<{ sourceId: string; status: string }> };
    assert.equal(bulkDetailBody.batch.status, "IMPORTED");
    assert.deepEqual(bulkDetailBody.items.map(item => item.sourceId), ["flat-001", "flat-002"]);
    assert.deepEqual(bulkDetailBody.items.map(item => item.status), ["PENDING", "PENDING"]);

    // Product acceptance target: persist 9,000 rows through the authenticated HTTP route.
    const bulk9000Csv = Buffer.from(
      "source_id,address,price\n" + Array.from({ length: 9_000 }, (_, index) =>
        "bulk-" + String(index + 1).padStart(5, "0") + ",Street " + (index + 1) + "," + (12_000_000 + index),
      ).join("\n"),
      "utf8",
    );
    const bulk9000Create = await fetch(origin + "/api/bulk-publication/batches/import", {
      method: "POST",
      headers: {
        ...bulkHeaders,
        "X-File-Name": "inventory-9000.csv",
        "Idempotency-Key": "http-bulk-import-9000",
      },
      body: bulk9000Csv,
    });
    assert.equal(bulk9000Create.status, 201, await bulk9000Create.clone().text());
    const bulk9000 = await bulk9000Create.json() as { batchId: string; totalItems: number };
    assert.equal(bulk9000.totalItems, 9_000);
    const persisted9000 = await pool.query(
      "SELECT COUNT(*)::int AS count FROM bulk_publication_batch_items WHERE batch_id=$1::uuid",
      [bulk9000.batchId],
    );
    assert.equal(persisted9000.rows[0]?.count, 9_000, "all 9,000 rows must be durably stored");
    const firstPage9000 = await fetch(origin + "/api/bulk-publication/batches/" + bulk9000.batchId + "?afterSequence=0&limit=100", {
      headers: { Cookie: cookie },
    });
    assert.equal(firstPage9000.status, 200);
    const firstPageBody = await firstPage9000.json() as { items: Array<{ sequenceNo: number }>; nextAfterSequence: number };
    assert.equal(firstPageBody.items.length, 100);
    assert.equal(firstPageBody.items[0]?.sequenceNo, 1);
    assert.equal(firstPageBody.nextAfterSequence, 100);
    const lastPage9000 = await fetch(origin + "/api/bulk-publication/batches/" + bulk9000.batchId + "?afterSequence=8900&limit=100", {
      headers: { Cookie: cookie },
    });
    assert.equal(lastPage9000.status, 200);
    const lastPageBody = await lastPage9000.json() as { items: Array<{ sequenceNo: number }> };
    assert.equal(lastPageBody.items.length, 100);
    assert.equal(lastPageBody.items.at(-1)?.sequenceNo, 9_000);

    const queueBeforeMapping = await fetch(origin + "/api/bulk-publication/batches/" + bulkCreated.batchId + "/queue", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "X-CSRF-Token": loginBody.csrfToken },
    });
    assert.equal(queueBeforeMapping.status, 409, "bulk intake must not start before an immutable field mapping is attached");

    const mappingCreate = await fetch(origin + "/api/bulk-publication/batches/" + bulkCreated.batchId + "/mapping-template", {
      method: "POST",
      headers: {
        Cookie: cookie, Origin: origin, "X-CSRF-Token": loginBody.csrfToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "HTTP integration mapping",
        sourceNamespace: "http-integration",
        rules: [{ targetField: "sourceId", sourceColumn: "source_id", transformation: { type: "trim" } }],
        requiredFields: ["sourceId"],
      }),
    });
    assert.equal(mappingCreate.status, 201, await mappingCreate.clone().text());

    const queueWithoutCsrf = await fetch(origin + "/api/bulk-publication/batches/" + bulkCreated.batchId + "/queue", {
      method: "POST", headers: { Cookie: cookie, Origin: origin },
    });
    assert.equal(queueWithoutCsrf.status, 403, "queue action must require CSRF");

    const bulkQueue = await fetch(origin + "/api/bulk-publication/batches/" + bulkCreated.batchId + "/queue", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "X-CSRF-Token": loginBody.csrfToken },
    });
    assert.equal(bulkQueue.status, 200, await bulkQueue.clone().text());
    assert.equal((await bulkQueue.json() as { batch: { status: string } }).batch.status, "QUEUED");

    const bulkPause = await fetch(origin + "/api/bulk-publication/batches/" + bulkCreated.batchId + "/pause", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "X-CSRF-Token": loginBody.csrfToken },
    });
    assert.equal(bulkPause.status, 200, await bulkPause.clone().text());
    assert.equal((await bulkPause.json() as { batch: { status: string } }).batch.status, "PAUSED");

    const invalidUtf8 = await fetch(origin + "/api/bulk-publication/batches/import", {
      method: "POST",
      headers: { ...bulkHeaders, "X-File-Name": "invalid.csv", "Idempotency-Key": "http-bulk-import-0002" },
      body: Buffer.from([0xff, 0xfe, 0xfd]),
    });
    assert.equal(invalidUtf8.status, 400, "CSV import must reject invalid UTF-8 rather than replacing bytes");


    const createReviewer = await fetch(origin + "/api/auth/users", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "X-CSRF-Token": loginBody.csrfToken, "Content-Type": "application/json" },
      body: JSON.stringify({ login: "reviewer.one", displayName: "Reviewer One", password: "reviewer-account-password-2026", role: "reviewer" }),
    });
    assert.equal(createReviewer.status, 201, await createReviewer.clone().text());
    const reviewerUser = (await createReviewer.json() as { user: { id: string } }).user;
    const grant = await fetch(origin + "/api/pkp/properties/" + propertyId + "/grants", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "X-CSRF-Token": loginBody.csrfToken, "Content-Type": "application/json" },
      body: JSON.stringify({ userId: reviewerUser.id }),
    });
    assert.equal(grant.status, 200, await grant.clone().text());

    const reviewerLogin = await fetch(origin + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ login: "reviewer.one", password: "reviewer-account-password-2026" }),
    });
    assert.equal(reviewerLogin.status, 200, await reviewerLogin.clone().text());
    const reviewerSetCookie = reviewerLogin.headers.get("set-cookie") ?? "";
    const reviewerSessionToken = /cs_session=([^;,]+)/.exec(reviewerSetCookie)?.[1];
    const reviewerCsrfToken = /cs_csrf=([^;,]+)/.exec(reviewerSetCookie)?.[1];
    assert.ok(reviewerSessionToken);
    assert.ok(reviewerCsrfToken);
    const reviewerCookie = "cs_session=" + reviewerSessionToken + "; cs_csrf=" + reviewerCsrfToken;

    const foreignBulkQueue = await fetch(origin + "/api/bulk-publication/batches/" + bulkCreated.batchId + "/queue", {
      method: "POST",
      headers: { Cookie: reviewerCookie, Origin: origin, "X-CSRF-Token": reviewerCsrfToken },
    });
    assert.equal(foreignBulkQueue.status, 409, "queue action must not operate on another employee's batch");


    const foreignBulkDetail = await fetch(origin + "/api/bulk-publication/batches/" + bulkCreated.batchId, {
      headers: { Cookie: reviewerCookie },
    });
    assert.equal(foreignBulkDetail.status, 404, "batch detail must be owner-scoped");

    const anonymousLegacyRead = await fetch(origin + "/api/objects");
    assert.equal(anonymousLegacyRead.status, 401, "legacy Content Studio APIs must reject anonymous requests");

    const reviewerLegacyRead = await fetch(origin + "/api/objects", { headers: { Cookie: reviewerCookie } });
    assert.equal(reviewerLegacyRead.status, 200, "reviewers may list only their granted objects");
    const reviewerObjects = (await reviewerLegacyRead.json() as { objects: Array<{ id: string }> }).objects;
    assert.deepEqual(reviewerObjects.map(object => object.id), [propertyId],
      "reviewer object listing must include only properties with an explicit grant");

    const reviewerLegacyWrite = await fetch(origin + "/api/competitor-gallery/reorder", {
      method: "POST",
      headers: { Cookie: reviewerCookie, Origin: origin, "X-CSRF-Token": reviewerCsrfToken, "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(reviewerLegacyWrite.status, 404, "unscoped legacy mutation routes must be hidden from non-admin users");

    const adminLegacyWriteWithoutCsrf = await fetch(origin + "/api/competitor-gallery/reorder", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(adminLegacyWriteWithoutCsrf.status, 403, "legacy writes must require CSRF validation");

    // Every photo mutation is behind the same legacy CSRF guard. A valid token
    // must pass the guard and reach route-level payload validation.
    for (const route of ["/api/photo-assess", "/api/photo-cover", "/api/photo-delete", "/api/photo-reorder"]) {
      const denied = await fetch(origin + route, {
        method: "POST",
        headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
        body: "{}",
      });
      assert.equal(denied.status, 403, route + " must reject missing CSRF");

      const routePayload = route === "/api/photo-assess"
        ? { propertyId, photos: [{ name: "csrf-check.jpg", dataUrl: "data:image/jpeg;base64,AA==" }] }
        : {};
      const acceptedByGuard = await fetch(origin + route, {
        method: "POST",
        headers: { Cookie: cookie, Origin: origin, "X-CSRF-Token": loginBody.csrfToken, "Content-Type": "application/json" },
        body: JSON.stringify(routePayload),
      });
      const expectedStatus = route === "/api/photo-assess" ? 503 : 400;
      assert.equal(acceptedByGuard.status, expectedStatus, route + " must pass CSRF and reach route handling");
    }

    const reviewerGrantedPhotoLibrary = await fetch(origin + "/api/photo-library?propertyId=" + propertyId, {
      headers: { Cookie: reviewerCookie },
    });
    assert.equal(reviewerGrantedPhotoLibrary.status, 200, await reviewerGrantedPhotoLibrary.clone().text());
    const reviewerUnassignedPhotoLibrary = await fetch(origin + "/api/photo-library?propertyId=" + randomUUID(), {
      headers: { Cookie: reviewerCookie },
    });
    assert.equal(reviewerUnassignedPhotoLibrary.status, 404, "property-scoped legacy reads must hide ungranted properties");

    const reviewerPhotoCover = await fetch(origin + "/api/photo-cover", {
      method: "POST",
      headers: { Cookie: reviewerCookie, Origin: origin, "X-CSRF-Token": reviewerCsrfToken, "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId, photoId: randomUUID() }),
    });
    assert.equal(reviewerPhotoCover.status, 404);
    assert.match(await reviewerPhotoCover.text(), /Фотография не найдена/,
      "a granted reviewer must pass role, CSRF and property-grant checks before photo-specific validation");

    const photoUnassignedPropertyId = randomUUID();
    await pool.query("INSERT INTO properties(id) VALUES ($1::uuid)", [photoUnassignedPropertyId]);
    const reviewerUnassignedPhotoCover = await fetch(origin + "/api/photo-cover", {
      method: "POST",
      headers: { Cookie: reviewerCookie, Origin: origin, "X-CSRF-Token": reviewerCsrfToken, "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId: photoUnassignedPropertyId, photoId: randomUUID() }),
    });
    assert.equal(reviewerUnassignedPhotoCover.status, 404);
    assert.match(await reviewerUnassignedPhotoCover.text(), /доступ не выдан/,
      "reviewer photo writes must remain fenced to explicitly granted properties");

    // Hold the gallery mutation inside PostgreSQL so a second session attempts
    // revocation after the final transaction has acquired the employee/grant locks.
    const photoRacePropertyId = randomUUID();
    const photoRaceId = randomUUID();
    await pool.query("INSERT INTO properties(id) VALUES ($1::uuid)", [photoRacePropertyId]);
    await pool.query(
      "INSERT INTO content_studio_property_grants(user_id,property_id,granted_by) VALUES($1::uuid,$2::uuid,$3::uuid)",
      [reviewerUser.id, photoRacePropertyId, adminUser.id],
    );
    await pool.query(
      "INSERT INTO listing_media(id,property_id,position,kind,captured_at) VALUES($1::uuid,$2::uuid,1,'OTHER',now())",
      [photoRaceId, photoRacePropertyId],
    );
    await pool.query("CREATE FUNCTION delay_reviewer_photo_cover() RETURNS trigger LANGUAGE plpgsql AS $func$ BEGIN PERFORM pg_sleep(2); RETURN NEW; END; $func$");
    await pool.query("CREATE TRIGGER delay_reviewer_photo_cover BEFORE UPDATE ON listing_media FOR EACH ROW EXECUTE FUNCTION delay_reviewer_photo_cover()");
    const photoCoverRace = fetch(origin + "/api/photo-cover", {
      method: "POST",
      headers: { Cookie: reviewerCookie, Origin: origin, "X-CSRF-Token": reviewerCsrfToken, "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId: photoRacePropertyId, photoId: photoRaceId }),
    });
    await new Promise(resolve => setTimeout(resolve, 500));
    const photoRevoker = await pool.connect();
    try {
      await photoRevoker.query("SET lock_timeout='100ms'");
      await assert.rejects(
        () => photoRevoker.query(
          "DELETE FROM content_studio_property_grants WHERE user_id=$1::uuid AND property_id=$2::uuid",
          [reviewerUser.id, photoRacePropertyId],
        ),
        (error: unknown) => typeof error === "object" && error !== null && "code" in error && error.code === "55P03",
        "reviewer photo mutation must hold the property grant FOR SHARE until its write commits",
      );
      const photoCoverRaceResponse = await photoCoverRace;
      assert.equal(photoCoverRaceResponse.status, 200, await photoCoverRaceResponse.clone().text());
      await photoRevoker.query("RESET lock_timeout");
      const revokedPhotoGrant = await photoRevoker.query(
        "DELETE FROM content_studio_property_grants WHERE user_id=$1::uuid AND property_id=$2::uuid RETURNING user_id",
        [reviewerUser.id, photoRacePropertyId],
      );
      assert.equal(revokedPhotoGrant.rowCount, 1, "photo grant revocation must succeed after the mutation commits");
    } finally {
      await photoRevoker.query("RESET lock_timeout").catch(() => undefined);
      photoRevoker.release();
    }

    const reviewerPropertyAccess = await fetch(origin + "/api/pkp/properties/" + propertyId + "/facts", {
      headers: { Cookie: reviewerCookie },
    });
    assert.equal(reviewerPropertyAccess.status, 200, "explicit property grant should permit reviewer access");

    const missingCsrfDraft = await fetch(origin + "/api/draft", {
      method: "POST",
      headers: { Cookie: reviewerCookie, "X-Property-ID": propertyId, "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId, area: "47.15" }),
    });
    assert.equal(missingCsrfDraft.status, 403, "reviewer draft generation must require CSRF");

    const ungrantedPropertyId = randomUUID();
    await pool.query("INSERT INTO properties(id) VALUES ($1::uuid)", [ungrantedPropertyId]);
    const ungrantedVersionId = randomUUID();
    await pool.query(
      "INSERT INTO content_versions(id,property_id,title,description,compliance_status,created_at) VALUES($1::uuid,$2::uuid,'Чужой заголовок','Чужое описание','REVIEW',now())",
      [ungrantedVersionId, ungrantedPropertyId],
    );
    const ungrantedVersionUpdate = await fetch(origin + "/api/versions/" + ungrantedVersionId, {
      method: "PUT",
      headers: { Cookie: reviewerCookie, Origin: origin, "X-CSRF-Token": reviewerCsrfToken, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Новый заголовок", description: "Новая версия." }),
    });
    assert.equal(ungrantedVersionUpdate.status, 404, "reviewer version edits must not cross property grants");
    const grantedVersionUpdate = await fetch(origin + "/api/versions/" + versionId, {
      method: "PUT",
      headers: { Cookie: reviewerCookie, Origin: origin, "X-CSRF-Token": reviewerCsrfToken, "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Проверенный заголовок", description: "Сохранённая новая версия." }),
    });
    assert.equal(grantedVersionUpdate.status, 200, await grantedVersionUpdate.clone().text());

    const ungrantedDraft = await fetch(origin + "/api/draft", {
      method: "POST",
      headers: { Cookie: reviewerCookie, Origin: origin, "X-CSRF-Token": reviewerCsrfToken, "X-Property-ID": ungrantedPropertyId, "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId: ungrantedPropertyId, area: "47.15" }),
    });
    assert.equal(ungrantedDraft.status, 404, "reviewer draft generation must not cross property grants");

    const grantedDraft = await fetch(origin + "/api/draft", {
      method: "POST",
      headers: { Cookie: reviewerCookie, Origin: origin, "X-CSRF-Token": reviewerCsrfToken, "X-Property-ID": propertyId, "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId, area: "47.15", city: "Synthetic City" }),
    });
    assert.equal(grantedDraft.status, 409, "granted reviewer request must pass access control but remain blocked by unconfirmed PKP facts");
    const grantedDraftBody = await grantedDraft.json() as { factVerification?: { eligible: boolean } };
    assert.equal(grantedDraftBody.factVerification?.eligible, false);

    const deniedProperty = await fetch(origin + "/api/pkp/properties/" + randomUUID() + "/facts", { headers: { Cookie: cookie } });
    assert.equal(deniedProperty.status, 404, "property UUID alone must not grant access");

    const listedFacts = await fetch(origin + "/api/pkp/properties/" + propertyId + "/facts", { headers: { Cookie: cookie } });
    assert.equal(listedFacts.status, 200, await listedFacts.clone().text());
    const factsBody = await listedFacts.json() as { facts: Array<{ id: string; evidence: Array<{ excerpt: string }> }> };
    assert.equal(factsBody.facts.length, 1);
    assert.equal(factsBody.facts[0]?.evidence.length, 1);

    const spoofedReviewer = await fetch(origin + "/api/pkp/facts/" + factId + "/review", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "X-CSRF-Token": loginBody.csrfToken, "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "confirm", note: "Reviewed evidence", reviewerId: "forged" }),
    });
    assert.equal(spoofedReviewer.status, 400, "client-supplied reviewer identity must not be accepted");

    const invalidReviewCsrf = await fetch(origin + "/api/pkp/facts/" + factId + "/review", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "X-CSRF-Token": "invalid", "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "confirm", note: "Reviewed evidence" }),
    });
    assert.equal(invalidReviewCsrf.status, 403);

    const factReview = await fetch(origin + "/api/pkp/facts/" + factId + "/review", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "X-CSRF-Token": loginBody.csrfToken, "Content-Type": "application/json" },
      body: JSON.stringify({ decision: "confirm", note: "Evidence checked by authenticated employee" }),
    });
    assert.equal(factReview.status, 200, await factReview.clone().text());
    assert.equal((await factReview.json() as { status: string }).status, "confirmed");

    const history = await fetch(origin + "/api/pkp/facts/" + factId + "/reviews", { headers: { Cookie: cookie } });
    assert.equal(history.status, 200);
    const historyBody = await history.json() as { reviews: Array<{ reviewerName: string; note: string }> };
    assert.equal(historyBody.reviews.length, 1);
    assert.equal(historyBody.reviews[0]?.reviewerName, "HTTP Admin");
    assert.equal(historyBody.reviews[0]?.note, "Evidence checked by authenticated employee");

    const auditIdentity = await pool.query(
      "SELECT reviewer_user_id::text FROM property_fact_reviews WHERE fact_id=$1::uuid",
      [factId],
    );
    assert.equal(auditIdentity.rows[0]?.reviewer_user_id, adminUser.id);

    const deactivateReviewer = await fetch(origin + "/api/auth/users/" + reviewerUser.id + "/deactivate", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "X-CSRF-Token": loginBody.csrfToken, "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(deactivateReviewer.status, 200, await deactivateReviewer.clone().text());
    const reviewerAfterDeactivation = await fetch(origin + "/api/auth/session", { headers: { Cookie: reviewerCookie } });
    assert.equal((await reviewerAfterDeactivation.json() as { authenticated: boolean }).authenticated, false,
      "deactivation must revoke active employee sessions");

    const authenticated = await fetch(origin + "/api/auth/session", { headers: { Cookie: cookie } });
    const sessionBody = await authenticated.json() as { authenticated: boolean; user: { login: string }; csrfToken: string };
    assert.equal(sessionBody.authenticated, true);
    assert.equal(sessionBody.user.login, "http.admin");
    assert.equal(sessionBody.csrfToken, loginBody.csrfToken);

    const badCsrf = await fetch(origin + "/api/auth/logout", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(badCsrf.status, 403);

    const logout = await fetch(origin + "/api/auth/logout", {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "X-CSRF-Token": loginBody.csrfToken, "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(logout.status, 200, await logout.clone().text());

    const afterLogout = await fetch(origin + "/api/auth/session", { headers: { Cookie: cookie } });
    assert.equal((await afterLogout.json() as { authenticated: boolean }).authenticated, false);
    assert.equal(invalidBody.error, "Invalid login or password.");
  } catch (error) {
    throw new Error((error instanceof Error ? error.message : String(error)) + "\nServer output:\n" + output);
  } finally {
    child?.kill("SIGTERM");
    if (child) await new Promise<void>(resolve => {
      if (child!.exitCode !== null) return resolve();
      child!.once("exit", () => resolve());
      setTimeout(() => { child!.kill("SIGKILL"); resolve(); }, 3000);
    });
    await pool?.end();
    await admin.query('DROP DATABASE IF EXISTS "' + database + '"').catch((error: unknown) => {
      console.error("Could not clean up isolated integration-test database", database, error);
    });
    await admin.end();
  }
});
