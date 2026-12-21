import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { collectDeveloperSiteCandidates } from "../src/integrations/property-collector/collect-developer-site.js";
import { isClearlyComplexScopedPage } from "../src/application/property/resolve-complex-seed.js";
import type { RawHttpResponse } from "../src/integrations/property-collector/safe-http-fetcher.js";

const origin = "https://developer-fixture.example.org";
const fixture = (name: string) => readFileSync(new URL(`./fixtures/developer-site/${name}`, import.meta.url), "utf8");

test("downloads discovered same-origin DOCX documents as durable passport artifacts", async () => {
  const html = '<a href="/documents/project-passport.docx">Документ DOCX</a>';
  const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);
  let id = 0;
  const result = await collectDeveloperSiteCandidates(`${origin}/`, {
    source: {
      id: "docx-source", kind: "DEVELOPER_WEBSITE", authority: "OFFICIAL_DEVELOPER",
      evidenceClass: "A", title: "Synthetic official developer site", url: origin,
      accessStatus: "ALLOWED", registeredAt: "2026-12-18T12:00:00.000Z",
    },
    observedAt: "2026-12-18T12:00:00.000Z",
    artifactUploadedBy: "manager-1",
    createId: kind => `${kind}-download-${++id}`,
    assignPage: () => ({ scope: "COMPLEX", subjectId: "complex-1" }),
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async url => url.pathname.endsWith(".docx")
        ? { statusCode: 200, headers: { "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }, body: bytes }
        : { statusCode: 200, headers: { "content-type": "text/html" }, body: html },
    },
  });
  assert.equal(result.downloadedDocuments.length, 1);
  assert.equal(result.downloadedDocuments[0]?.fileName, "project-passport.docx");
  const artifact = result.artifacts.find(item => item.id === result.downloadedDocuments[0]?.artifactId);
  assert.equal(artifact?.storageRef, `artifact:${artifact?.id}`);
  assert.equal(artifact?.originUrl, `${origin}/documents/project-passport.docx`);
  assert.equal(artifact?.mediaType, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  const raw = result.rawArtifacts.find(item => item.artifactId === artifact?.id);
  assert.deepEqual(Array.from(raw?.content ?? []), Array.from(bytes));
  assert.equal(raw?.fileName, "project-passport.docx");
  assert.equal(raw?.uploadedBy, "manager-1");
});

test("mapping-only collection persists only explicitly assigned pages and exposes remaining pages", async () => {
  const fixtures = new Map([
    ["/", fixture("index.html")],
    ["/apartments", fixture("apartments.html")],
    ["/building-1", fixture("building-1.html")],
  ]);
  let id = 0;
  const result = await collectDeveloperSiteCandidates(`${origin}/`, {
    source: {
      id: "mapping-source", kind: "DEVELOPER_WEBSITE", authority: "OFFICIAL_DEVELOPER",
      evidenceClass: "A", title: "Synthetic official developer site", url: origin,
      accessStatus: "ALLOWED", registeredAt: "2026-12-18T12:00:00.000Z",
    },
    observedAt: "2026-12-18T12:00:00.000Z",
    onlyAssignedPages: true,
    skipSeedPage: true,
    assignPage: ({ url }) => url.endsWith("/apartments") ? { scope: "BUILDING", subjectId: "building-1" } : undefined,
    createId: kind => `${kind}-mapping-${++id}`,
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async url => ({ statusCode: fixtures.has(url.pathname) ? 200 : 404, headers: { "content-type": "text/html; charset=utf-8" }, body: fixtures.get(url.pathname) ?? "" }),
    },
  });
  assert.ok(result.factCandidates.length > 0);
  assert.ok(result.factCandidates.every(fact => fact.scope === "BUILDING" && fact.subjectId === "building-1"));
  assert.equal(result.artifacts.length, 1);
  assert.equal(result.artifacts.map(artifact => artifact.url).join(""), `${origin}/apartments`);
  assert.ok(result.unassignedPages.some(page => page.url.endsWith("/building-1")));
  assert.ok(!result.unassignedPages.some(page => page.url === `${origin}/`));
});
test("collects sourced CANDIDATE facts with artifacts and evidence while requiring explicit scope assignment", async () => {
  const fixtures = new Map([
    ["/", fixture("index.html")],
    ["/apartments", fixture("apartments.html")],
    ["/building-1", fixture("building-1.html")],
  ]);
  const request = async (url: URL): Promise<RawHttpResponse> => {
    const body = fixtures.get(url.pathname);
    return {
      statusCode: body ? 200 : 404,
      headers: { "content-type": "text/html; charset=utf-8" },
      body: body ?? "",
    };
  };
  let nextId = 0;
  const result = await collectDeveloperSiteCandidates(`${origin}/`, {
    source: {
      id: "registered-developer-source",
      kind: "DEVELOPER_WEBSITE",
      authority: "OFFICIAL_DEVELOPER",
      evidenceClass: "A",
      title: "Synthetic official developer site",
      url: origin,
      accessStatus: "ALLOWED",
      registeredAt: "2026-12-18T12:00:00.000Z",
    },
    observedAt: "2026-12-18T12:00:00.000Z",
    createId: (kind) => `${kind}-${++nextId}`,
    assignPage: ({ url }) => {
      if (url.endsWith("/apartments")) return { scope: "LOT", subjectId: "lot-1204" };
      if (url.endsWith("/building-1")) return { scope: "BUILDING", subjectId: "building-1" };
      if (url === `${origin}/`) return { scope: "COMPLEX", subjectId: "complex-1" };
      return undefined;
    },
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request,
    },
  });

  assert.equal(result.pages.length, 3);
  assert.equal(result.artifacts.length, 3);
  assert.equal(result.rawArtifacts.length, 3);
  assert.ok(result.rawArtifacts.every((item) => item.content.length > 0));
  assert.ok(result.discoveredDocuments.some((item) => item.url.endsWith(".pdf")));
  assert.ok(result.factCandidates.length >= 5);
  assert.ok(result.evidence.length >= result.factCandidates.length);
  assert.ok(result.factCandidates.every((fact) => fact.status === "CANDIDATE"));
  assert.ok(result.artifacts.every((artifact) => /^[a-f0-9]{64}$/.test(artifact.sha256)));
  assert.ok(result.evidence.every((item) => !!item.artifactId && !!item.locator));
  assert.ok(result.factCandidates.some((fact) => fact.scope === "LOT" && fact.subjectId === "lot-1204"));
  assert.ok(result.factCandidates.some((fact) => fact.scope === "BUILDING" && fact.subjectId === "building-1"));
  assert.ok(result.factCandidates.some((fact) => fact.scope === "COMPLEX" && fact.subjectId === "complex-1"));
});

test("does not turn a page hint into passport scope when caller declines assignment", async () => {
  const result = await collectDeveloperSiteCandidates(`${origin}/`, {
    source: {
      id: "registered-developer-source",
      kind: "DEVELOPER_WEBSITE",
      authority: "OFFICIAL_DEVELOPER",
      evidenceClass: "A",
      title: "Synthetic official developer site",
      url: origin,
      accessStatus: "ALLOWED",
      registeredAt: "2026-12-18T12:00:00.000Z",
    },
    observedAt: "2026-12-18T12:00:00.000Z",
    createId: (kind) => `${kind}-1`,
    assignPage: () => undefined,
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async () => ({
        statusCode: 200,
        headers: { "content-type": "text/html" },
        body: fixture("index.html"),
      }),
    },
  });
  assert.equal(result.factCandidates.length, 0);
  assert.equal(result.evidence.length, 0);
  assert.ok(result.skipped.some((item) => item.reason.includes("explicit")));
});

test("rejects a source that is not registered and explicitly allowed as official developer website", async () => {
  await assert.rejects(() => collectDeveloperSiteCandidates(`${origin}/`, {
    source: {
      id: "unapproved-source",
      kind: "DEVELOPER_WEBSITE",
      authority: "OFFICIAL_DEVELOPER",
      evidenceClass: "A",
      title: "Unapproved source",
      url: origin,
      accessStatus: "RESTRICTED",
      registeredAt: "2026-12-18T12:00:00.000Z",
    },
    observedAt: "2026-12-18T12:00:00.000Z",
    createId: (kind) => `${kind}-1`,
    assignPage: () => ({ scope: "COMPLEX", subjectId: "complex-1" }),
  }), /allowed, registered official developer website/i);
});

test("rejects a seed URL outside the registered source origin", async () => {
  await assert.rejects(() => collectDeveloperSiteCandidates("https://other.example.org/", {
    source: {
      id: "registered-developer-source",
      kind: "DEVELOPER_WEBSITE",
      authority: "OFFICIAL_DEVELOPER",
      evidenceClass: "A",
      title: "Synthetic official developer site",
      url: origin,
      accessStatus: "ALLOWED",
      registeredAt: "2026-12-18T12:00:00.000Z",
    },
    observedAt: "2026-12-18T12:00:00.000Z",
    createId: (kind) => `${kind}-1`,
    assignPage: () => ({ scope: "COMPLEX", subjectId: "complex-1" }),
  }), /registered developer source origin/i);
});

test("downloads discovered RTF documents as immutable original artifacts", async () => {
  const html = '<a href="/documents/project-passport.rtf">Документ RTF</a>';
  const bytes = Buffer.from("{\\rtf1\\ansi Паспорт объекта}", "utf8");
  let id = 0;
  const result = await collectDeveloperSiteCandidates(origin + "/", {
    source: {
      id: "rtf-source", kind: "DEVELOPER_WEBSITE", authority: "OFFICIAL_DEVELOPER",
      evidenceClass: "A", title: "Synthetic official developer site", url: origin,
      accessStatus: "ALLOWED", registeredAt: "2026-12-18T12:00:00.000Z",
    },
    observedAt: "2026-12-18T12:00:00.000Z",
    artifactUploadedBy: "manager-1",
    createId: kind => kind + "-rtf-" + (++id),
    assignPage: () => ({ scope: "COMPLEX", subjectId: "complex-1" }),
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async url => url.pathname.endsWith(".rtf")
        ? { statusCode: 200, headers: { "content-type": "application/rtf" }, body: bytes }
        : { statusCode: 200, headers: { "content-type": "text/html" }, body: html },
    },
  });
  assert.equal(result.downloadedDocuments.length, 1);
  assert.equal(result.downloadedDocuments[0]?.fileName, "project-passport.rtf");
  const artifact = result.artifacts.find(item => item.id === result.downloadedDocuments[0]?.artifactId);
  assert.equal(artifact?.mediaType, "application/rtf");
  assert.equal(artifact?.originUrl, origin + "/documents/project-passport.rtf");
  const raw = result.rawArtifacts.find(item => item.artifactId === artifact?.id);
  assert.deepEqual(Array.from(raw?.content ?? []), Array.from(bytes));
  assert.equal(raw?.fileName, "project-passport.rtf");
});

test("autonomous intake reuses seed fetch and quarantines untyped or narrower-scope pages", async () => {
  const seedUrl = origin + "/project";
  const seedHtml = `<html><body>
    <script type="application/ld+json">{"@type":"ApartmentComplex","name":"ЖК Речной парк","address":{"addressLocality":"Воронеж"}}</script>
    <a href="/about">О проекте</a><a href="/apartments">Квартиры и планировки</a>
  </body></html>`;
  const aboutHtml = `<script type="application/ld+json">{"@type":"ApartmentComplex","name":"ЖК Речной парк","description":"Описание проекта"}</script><main><h1>О жилом квартале</h1><p>Закрытая территория и прогулочные аллеи для жителей жилого комплекса.</p></main>`;
  const apartmentsHtml = `<script type="application/ld+json">{"@type":"Apartment","name":"Квартира 12","floorSize":{"value":54}}</script>`;
  const requests: string[] = [];
  let id = 0;
  const result = await collectDeveloperSiteCandidates(seedUrl, {
    source: {
      id: "secondary-intake-source", kind: "SECONDARY", authority: "SECONDARY",
      evidenceClass: "D", title: "User-supplied public URL", url: seedUrl,
      accessStatus: "ALLOWED", registeredAt: "2026-12-20T12:00:00.000Z",
    },
    allowSecondarySource: true,
    strictSubjectHints: true,
    seedPageSnapshot: {
      finalUrl: seedUrl,
      body: seedHtml,
      bodyBytes: new Uint8Array(Buffer.from(seedHtml)),
      contentType: "text/html; charset=utf-8",
    },
    observedAt: "2026-12-20T12:00:00.000Z",
    seedPageAssignment: { scope: "COMPLEX", subjectId: "complex-1" },
    assignPage: ({ extraction }) => extraction && isClearlyComplexScopedPage(extraction)
      ? { scope: "COMPLEX", subjectId: "complex-1" }
      : undefined,
    createId: kind => kind + "-auto-" + (++id),
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async url => {
        requests.push(url.pathname);
        const body = url.pathname === "/about" ? aboutHtml : url.pathname === "/apartments" ? apartmentsHtml : "";
        return { statusCode: body ? 200 : 404, headers: { "content-type": "text/html; charset=utf-8" }, body };
      },
    },
  });
  assert.equal(requests.includes("/project"), false, "seed HTML must be reused, not fetched again");
  assert.ok(requests.includes("/about"));
  assert.ok(requests.includes("/apartments"));
  assert.ok(result.factCandidates.length > 0);
  assert.ok(result.factCandidates.every(fact => fact.scope === "COMPLEX" && fact.subjectId === "complex-1"));
  assert.ok(result.unassignedPages.some(page => page.url.endsWith("/apartments")));
  assert.ok(result.evidence.some(item => item.locatorKind === "TEXT_EXCERPT" && item.excerpt?.includes("Закрытая территория")));
  assert.ok(!result.factCandidates.some(fact => String(fact.normalizedValue).includes("Закрытая территория")), "visible copy is evidence context, not an automatically generated fact");
});


test("persists microdata candidates with structured evidence locators", async () => {
  const html = `<div itemscope itemtype="https://schema.org/ApartmentComplex">
    <span itemprop="name">ЖК Речной парк</span>
    <div itemprop="address" itemscope itemtype="https://schema.org/PostalAddress">
      <span itemprop="addressLocality">Воронеж</span>
    </div>
    <p itemprop="description">Современный жилой комплекс с благоустроенной территорией.</p>
  </div>`;
  let id = 0;
  const result = await collectDeveloperSiteCandidates(origin + "/", {
    source: {
      id: "microdata-source", kind: "DEVELOPER_WEBSITE", authority: "OFFICIAL_DEVELOPER",
      evidenceClass: "A", title: "Synthetic official developer site", url: origin,
      accessStatus: "ALLOWED", registeredAt: "2026-12-18T12:00:00.000Z",
    },
    observedAt: "2026-12-18T12:00:00.000Z",
    seedPageAssignment: { scope: "COMPLEX", subjectId: "complex-1" },
    createId: kind => kind + "-microdata-" + (++id),
    assignPage: () => undefined,
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async () => ({ statusCode: 200, headers: { "content-type": "text/html" }, body: html }),
    },
  });
  assert.ok(result.factCandidates.some(fact => fact.factKey === "complex.name" && fact.extractionMethod === "STRUCTURED_DATA"));
  assert.ok(result.evidence.some(item => item.locatorKind === "TEXT_EXCERPT" && item.locator.startsWith("microdata[item")));
  assert.ok(result.factCandidates.every(fact => fact.status === "CANDIDATE"));
});


test("does not promote untyped page description even when caller assigns the project path", async () => {
  const html = `<html><head><meta name="description" content="Жилой комплекс с благоустроенным двором и панорамными балконами." /></head>
    <body><main><p>В проекте предусмотрены прогулочные зоны и места для отдыха жителей.</p></main></body></html>`;
  let id = 0;
  const result = await collectDeveloperSiteCandidates(`${origin}/project`, {
    source: {
      id: "path-scoped-source", kind: "DEVELOPER_WEBSITE", authority: "OFFICIAL_DEVELOPER",
      evidenceClass: "A", title: "Synthetic official developer site", url: origin,
      accessStatus: "ALLOWED", registeredAt: "2026-12-18T12:00:00.000Z",
    },
    observedAt: "2026-12-18T12:00:00.000Z",
    createId: kind => `${kind}-path-${++id}`,
    seedPageAssignment: { scope: "COMPLEX", subjectId: "complex-1", basis: "PROJECT_PATH" },
    assignPage: () => undefined,
    onlyAssignedPages: true,
    strictSubjectHints: true,
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async () => ({ statusCode: 200, headers: { "content-type": "text/html" }, body: html }),
    },
  });
  assert.equal(result.factCandidates.length, 0, "untyped metadata must not become a passport fact");
  assert.equal(result.artifacts.length, 1, "the assigned page is still retained as source material");
  assert.ok(result.evidence.some(item => item.excerpt?.includes("прогулочные зоны")));
});

test("deduplicates the same discovered page across trailing-slash URL variants", async () => {
  const seedHtml = `<html><body>
    <a href="/project/details">Ход строительства</a>
    <a href="/project/details/">Подробнее о ходе строительства</a>
  </body></html>`;
  const childHtml = `<html><head><title>Ход строительства</title></head><body><main>
    <p>Выполняется благоустройство дворовой территории и внутренних проездов.</p>
  </main></body></html>`;
  let id = 0;
  const result = await collectDeveloperSiteCandidates(`${origin}/project`, {
    source: {
      id: "dedupe-source", kind: "DEVELOPER_WEBSITE", authority: "OFFICIAL_DEVELOPER",
      evidenceClass: "A", title: "Synthetic official developer site", url: origin,
      accessStatus: "ALLOWED", registeredAt: "2026-12-18T12:00:00.000Z",
    },
    observedAt: "2026-12-18T12:00:00.000Z",
    createId: kind => `${kind}-dedupe-${++id}`,
    seedPageAssignment: { scope: "COMPLEX", subjectId: "complex-1" },
    assignPage: () => ({ scope: "COMPLEX", subjectId: "complex-1" }),
    onlyAssignedPages: true,
    strictSubjectHints: true,
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async (url: URL) => ({
        statusCode: 200,
        headers: { "content-type": "text/html" },
        body: new URL(url).pathname.endsWith("/project") ? seedHtml : childHtml,
      }),
    },
  });
  assert.equal(result.pages.length, 2, "seed and one canonical child page should be processed once each");
  assert.equal(result.artifacts.length, 2);
  assert.equal(new Set(result.artifacts.map(artifact => artifact.url)).size, 2);
  assert.equal(result.unassignedPages.length, 0);
});


test("deduplicates distinct page URLs that declare the same in-origin canonical URL", async () => {
  const seedHtml = '<html><body><a href="/project/details-a">Ход строительства корпуса</a><a href="/project/details-b">Подробнее о ходе строительства</a></body></html>';
  const childA = '<html><head><link rel="canonical" href="/project/details"><title>Ход строительства</title></head><body><p>Выполняется благоустройство территории.</p></body></html>';
  const childB = '<html><head><link rel="canonical" href="' + origin + '/project/details/"><title>Ход строительства</title></head><body><p>Выполняется отделка мест общего пользования.</p></body></html>';
  let id = 0;
  const result = await collectDeveloperSiteCandidates(origin + '/project', {
    source: {
      id: "canonical-dedupe-source", kind: "DEVELOPER_WEBSITE", authority: "OFFICIAL_DEVELOPER",
      evidenceClass: "A", title: "Synthetic official developer site", url: origin,
      accessStatus: "ALLOWED", registeredAt: "2026-12-21T12:00:00.000Z",
    },
    observedAt: "2026-12-21T12:00:00.000Z",
    createId: kind => kind + "-canonical-" + (++id),
    seedPageAssignment: { scope: "COMPLEX", subjectId: "complex-canonical" },
    assignPage: () => ({ scope: "COMPLEX", subjectId: "complex-canonical" }),
    onlyAssignedPages: true,
    strictSubjectHints: true,
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async (url: URL) => {
        const path = new URL(url).pathname;
        const body = path === "/project" ? seedHtml : path.endsWith("details-a") ? childA : childB;
        return { statusCode: 200, headers: { "content-type": "text/html" }, body };
      },
    },
  });
  assert.equal(result.pages.length, 2, "seed and one canonical child page should be processed");
  assert.equal(result.artifacts.length, 2);
  assert.equal(result.skipped.filter(item => item.reason.includes("Duplicate canonical page URL")).length, 1);
});

test("ignores cross-origin canonical URLs when choosing a page deduplication identity", async () => {
  const html = '<html><head><link rel="canonical" href="https://attacker.example/shared"></head><body><p>Ход строительства: выполняется благоустройство двора.</p></body></html>';
  let id = 0;
  const result = await collectDeveloperSiteCandidates(origin + '/project', {
    source: {
      id: "cross-origin-canonical-source", kind: "DEVELOPER_WEBSITE", authority: "OFFICIAL_DEVELOPER",
      evidenceClass: "A", title: "Synthetic official developer site", url: origin,
      accessStatus: "ALLOWED", registeredAt: "2026-12-21T12:00:00.000Z",
    },
    observedAt: "2026-12-21T12:00:00.000Z",
    createId: kind => kind + "-cross-canonical-" + (++id),
    seedPageAssignment: { scope: "COMPLEX", subjectId: "complex-cross-canonical" },
    assignPage: () => ({ scope: "COMPLEX", subjectId: "complex-cross-canonical" }),
    onlyAssignedPages: true,
    strictSubjectHints: true,
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async () => ({ statusCode: 200, headers: { "content-type": "text/html" }, body: html }),
    },
  });
  assert.equal(result.pages.length, 1);
  assert.equal(result.artifacts.length, 1);
});

test("collects explicitly labelled visible fields as CANDIDATE facts with excerpt evidence", async () => {
  const html = `
    <html><body><main>
      <h1>ЖК «Речной парк»</h1>
      <p>Адрес ЖК: г. Воронеж, ул. Набережная, 10</p>
      <p>Застройщик: ООО «СЗ Речной парк»</p>
    </main></body></html>`;
  let id = 0;
  const result = await collectDeveloperSiteCandidates(`${origin}/projects/river-park`, {
    source: {
      id: "visible-text-source", kind: "DEVELOPER_WEBSITE", authority: "OFFICIAL_DEVELOPER",
      evidenceClass: "A", title: "Synthetic official developer site", url: origin,
      accessStatus: "ALLOWED", registeredAt: "2026-12-21T12:00:00.000Z",
    },
    observedAt: "2026-12-21T12:00:00.000Z",
    seedPageAssignment: { scope: "COMPLEX", subjectId: "complex-visible" },
    assignPage: () => ({ scope: "COMPLEX", subjectId: "complex-visible" }),
    strictSubjectHints: true,
    createId: kind => `${kind}-visible-${++id}`,
    fetchOptions: {
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      request: async () => ({
        statusCode: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
        body: html,
      }),
    },
  });

  for (const key of ["complex.name", "complex.city", "complex.street_address", "complex.developer"]) {
    const fact = result.factCandidates.find((candidate) => candidate.factKey === key);
    assert.ok(fact, `missing ${key}`);
    assert.equal(fact.status, "CANDIDATE");
    assert.equal(fact.scope, "COMPLEX");
    assert.equal(fact.subjectId, "complex-visible");
    assert.equal(fact.extractionMethod, "FIELD_MAPPING");
    const evidence = result.evidence.find((item) => item.id === fact.evidenceId);
    assert.equal(evidence?.locatorKind, "TEXT_EXCERPT");
  }
  const nameFact = result.factCandidates.find((candidate) => candidate.factKey === "complex.name")!;
  const nameEvidence = result.evidence.find((item) => item.id === nameFact.evidenceId);
  assert.equal(nameEvidence?.locator, "h1[0]");
  assert.equal(nameEvidence?.excerpt, "ЖК «Речной парк»");
});

