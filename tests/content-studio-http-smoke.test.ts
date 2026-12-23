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
  child.stderr?.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });

  try {
    await waitForServer(baseUrl, child);

    const conversationsPage = await fetch(baseUrl + "/conversations");
    assert.equal(conversationsPage.status, 200);
    const conversationsHtml = await conversationsPage.text();
    assert.match(conversationsHtml, /Переписки с покупателями/);
    assert.match(conversationsHtml, /только чтение/);
    assert.match(conversationsHtml, /История из защищённого хранилища/);
    const unavailableConversations = await fetch(baseUrl + "/api/avito/conversations");
    assert.equal(unavailableConversations.status, 503, "conversation API must fail closed without database/account configuration");

    const page = await fetch(baseUrl + "/");
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /Демонстрация без API и реальных данных/);
    assert.match(html, /Запустить синтетическую демонстрацию/);
    assert.match(html, /Повторно проверить после правки/);
    assert.match(html, /Черновик для проверки/);
    assert.match(html, /Дополнительные редакционные варианты — необязательно/);
    assert.match(html, /Дополнительные варианты не нужно сравнивать/);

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

test("Content Studio conversation workspace and API require Basic Auth when configured", { timeout: 30_000 }, async () => {
  const port = await reservePort();
  const baseUrl = "http://127.0.0.1:" + port;
  const password = "test-only-content-studio-password";
  const env = { ...process.env };
  delete env.OPENAI_API_KEY;
  delete env.DATABASE_URL;
  env.CONTENT_STUDIO_HOST = "127.0.0.1";
  env.CONTENT_STUDIO_PORT = String(port);
  env.PORT = String(port);
  env.CONTENT_STUDIO_ACCESS_USER = "operator";
  env.CONTENT_STUDIO_ACCESS_PASSWORD = password;

  const child = spawn(process.execPath, ["--import", "tsx", "scripts/content-studio-server.ts"], {
    cwd: process.cwd(), env, stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  child.stderr?.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
  const authorization = "Basic " + Buffer.from("operator:" + password).toString("base64");
  try {
    await waitForServer(baseUrl, child);
    const pageWithoutAuth = await fetch(baseUrl + "/conversations");
    assert.equal(pageWithoutAuth.status, 401);
    assert.ok(pageWithoutAuth.headers.get("www-authenticate")?.startsWith("Basic"));
    const apiWithoutAuth = await fetch(baseUrl + "/api/avito/conversations");
    assert.equal(apiWithoutAuth.status, 401);

    const pageWithAuth = await fetch(baseUrl + "/conversations", {
      headers: { authorization: authorization },
    });
    assert.equal(pageWithAuth.status, 200);
    const apiWithAuth = await fetch(baseUrl + "/api/avito/conversations", {
      headers: { authorization: authorization },
    });
    assert.equal(apiWithAuth.status, 503, "valid auth reaches the fail-closed missing-database guard");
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

