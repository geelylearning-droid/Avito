import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import test from "node:test";
import mammoth from "mammoth";

async function reservePort(): Promise<number> {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const address = probe.address();
  if (!address || typeof address === "string") throw new Error("Could not reserve a local port");
  const port = address.port;
  await new Promise<void>((resolve, reject) => probe.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForServer(baseUrl: string, child: ChildProcess): Promise<void> {
  const deadline = Date.now() + 15_000;
  let lastError: unknown;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error("Content Studio exited before becoming ready");
    try {
      const response = await fetch(baseUrl + "/health");
      if (response.ok) return;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 75));
  }
  throw new Error("Content Studio did not become ready: " + String(lastError));
}

test("Content Studio serves the synthetic generation and edit/re-review flow over loopback HTTP", { timeout: 45_000 }, async () => {
  const port = await reservePort();
  const baseUrl = "http://127.0.0.1:" + port;
  const env = { ...process.env };
  delete env.OPENAI_API_KEY;
  delete env.DATABASE_URL;
  env.CONTENT_STUDIO_HOST = "127.0.0.1";
  env.CONTENT_STUDIO_PORT = String(port);
  env.PORT = String(port);

  const child = spawn(process.execPath, ["--import", "tsx", "scripts/content-studio-server.ts"], {
    cwd: process.cwd(),
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr?.on("data", (chunk: Buffer) => { stderr += chunk.toString(); 
test("remote Content Studio disables passport synthetic demo and rejects its API routes", { timeout: 30_000 }, async () => {
  const port = await reservePort();
  const baseUrl = "http://127.0.0.1:" + port;
  const env = { ...process.env };
  delete env.OPENAI_API_KEY;
  delete env.DATABASE_URL;
  env.CONTENT_STUDIO_HOST = "0.0.0.0";
  env.CONTENT_STUDIO_PORT = String(port);
  env.PORT = String(port);

  const child = spawn(process.execPath, ["--import", "tsx", "scripts/content-studio-server.ts"], {
    cwd: process.cwd(),
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr?.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });

  try {
    await waitForServer(baseUrl, child);
    const page = await fetch(baseUrl + "/");
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /id="passport-synthetic-run" disabled/);
    assert.match(html, /Доступно только при локальном запуске/);
    assert.match(html, /демонстрация отключена/);

    const response = await fetch(baseUrl + "/api/passport-synthetic-first-listing", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    assert.equal(response.status, 403);
  } finally {
    child.kill("SIGTERM");
    await Promise.race([
      once(child, "exit"),
      new Promise((resolve) => setTimeout(resolve, 3_000)),
    ]);
    if (child.exitCode === null) child.kill("SIGKILL");
    if (child.exitCode !== 0 && child.exitCode !== null) {
      assert.equal(child.exitCode, 0, "Content Studio child process failed: " + stderr);
    }
  }
});
});

  try {
    await waitForServer(baseUrl, child);

    const page = await fetch(baseUrl + "/");
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /Демонстрация без API и реальных данных/);
    assert.match(html, /Запустить синтетическую демонстрацию/);
    assert.match(html, /Повторно проверить после правки/);
    assert.match(html, /Черновик для проверки/);
    assert.match(html, /Дополнительные редакционные варианты — необязательно/);
    assert.match(html, /Дополнительные варианты не нужно сравнивать/);
    assert.match(html, /id="passport-synthetic-run"/);
    assert.match(html, /Быстрый просмотр полного процесса/);

    const passportListingResponse = await fetch(baseUrl + "/api/passport-synthetic-first-listing", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    assert.equal(passportListingResponse.status, 200);
    const passportListing = await passportListingResponse.json() as {
      label: string;
      passport: { id: string; version: number; status: string };
      selectedLotId: string;
      factLineage: Array<{ key: string; passportId: string }>;
      listing: { title: string; description: string; complianceStatus: string; variants: Array<{ title: string }> };
      export: { filename: string; mimeType: string };
      persisted: boolean;
      published: boolean;
    };
    assert.match(passportListing.label, /СИНТЕТИЧЕСКИЕ ДАННЫЕ/);
    assert.equal(passportListing.passport.status, "DRAFT");
    assert.equal(passportListing.passport.version, 1);
    assert.ok(passportListing.selectedLotId);
    assert.ok(passportListing.factLineage.length > 0);
    assert.ok(passportListing.factLineage.every((fact) => fact.passportId === passportListing.passport.id));
    assert.ok(passportListing.listing.title && passportListing.listing.description);
    assert.ok(passportListing.listing.variants.length >= 2);
    assert.notEqual(passportListing.listing.complianceStatus, "BLOCKED");
    assert.equal(passportListing.export.filename, "synthetic-first-listing.docx");
    assert.equal(passportListing.persisted, false);
    assert.equal(passportListing.published, false);

    const passportDocxResponse = await fetch(baseUrl + "/api/passport-synthetic-first-listing.docx", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    assert.equal(passportDocxResponse.status, 200);
    assert.ok((passportDocxResponse.headers.get("content-type") ?? "").includes("application/vnd.openxmlformats-officedocument.wordprocessingml.document"));
    const passportDocx = await mammoth.extractRawText({ buffer: Buffer.from(await passportDocxResponse.arrayBuffer()) });
    assert.match(passportDocx.value, /СИНТЕТИЧЕСКИЕ ДАННЫЕ — НЕ ДЛЯ ПУБЛИКАЦИИ/);
    assert.match(passportDocx.value, /Запросите подробную презентацию ЖК/);

    const generatedResponse = await fetch(baseUrl + "/api/synthetic-demo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    assert.equal(generatedResponse.status, 200);
    const generated = await generatedResponse.json() as {
      model: string;
      saved: boolean;
      published: boolean;
      variants: Array<{ angle: string; title: string; description: string; complianceStatus: string }>;
    };
    assert.equal(generated.model, "deterministic-synthetic-demo");
    assert.equal(generated.saved, false);
    assert.equal(generated.published, false);
    assert.deepEqual(generated.variants.map((variant) => variant.angle), [
      "FACT_FIRST", "LIFESTYLE",
    ]);
    assert.ok(generated.variants.every((variant) => variant.title && variant.description));
    assert.ok(generated.variants.every((variant) => variant.complianceStatus !== "BLOCKED"));

    const editedDescription = "Отредактированный тестовый текст. Напишите в чат.";
    const reviewResponse = await fetch(baseUrl + "/api/synthetic-demo/review", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        angle: "LIFESTYLE",
        title: "Тестовый заголовок квартиры",
        description: editedDescription,
      }),
    });
    assert.equal(reviewResponse.status, 200);
    const reviewed = await reviewResponse.json() as {
      description: string;
      complianceStatus: string;
      saved: boolean;
      published: boolean;
      newBuildAcceptance: { status: string };
      critique: { issues: unknown[] };
    };
    assert.equal(reviewed.description, editedDescription);
    assert.notEqual(reviewed.complianceStatus, "BLOCKED");
    assert.equal(reviewed.saved, false);
    assert.equal(reviewed.published, false);
    assert.equal(reviewed.newBuildAcceptance.status, "NEEDS_DATA");
    assert.ok(reviewed.critique.issues.length > 0);

    const docxResponse = await fetch(baseUrl + "/api/property-passport/export-docx", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Двухкомнатная квартира · 61,4 м²",
        description: "Две отдельные спальни и кухня-гостиная.\nНапишите в чат за презентацией ЖК.",
        displayedCharacteristics: ["Площадь: 61,4 м²", "Этаж: 8", "Срок сдачи: IV квартал 2027"],
      }),
    });
    assert.equal(docxResponse.status, 200);
    assert.ok((docxResponse.headers.get("content-type") ?? "").includes("application/vnd.openxmlformats-officedocument.wordprocessingml.document"));
    assert.ok((docxResponse.headers.get("content-disposition") ?? "").includes("avito-listing.docx"));
    const docxBytes = Buffer.from(await docxResponse.arrayBuffer());
    const extractedDocx = await mammoth.extractRawText({ buffer: docxBytes });
    assert.match(extractedDocx.value, /Двухкомнатная квартира · 61,4 м²/);
    assert.match(extractedDocx.value, /Две отдельные спальни и кухня-гостиная/);
    assert.match(extractedDocx.value, /Площадь: 61,4 м²/);
    assert.match(extractedDocx.value, /Срок сдачи: IV квартал 2027/);

    const invalidDocx = await fetch(baseUrl + "/api/property-passport/export-docx", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "", description: "Описание", displayedCharacteristics: [] }),
    });
    assert.equal(invalidDocx.status, 400);

    const invalidReview = await fetch(baseUrl + "/api/synthetic-demo/review", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ angle: "UNKNOWN", title: "x", description: "y" }),
    });
    assert.equal(invalidReview.status, 400);
  } finally {
    child.kill("SIGTERM");
    await Promise.race([
      once(child, "exit"),
      new Promise((resolve) => setTimeout(resolve, 3_000)),
    ]);
    if (child.exitCode === null) child.kill("SIGKILL");
    if (child.exitCode !== 0 && child.exitCode !== null) {
      assert.equal(child.exitCode, 0, "Content Studio child process failed: " + stderr);
    }
  }
});
