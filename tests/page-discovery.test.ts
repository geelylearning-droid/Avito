import assert from "node:assert/strict";
import test from "node:test";
import { discoverRelevantPages } from "../src/integrations/property-collector/page-discovery.js";

const baseUrl = "https://developer.example.org/complex/";

test("ranks relevant same-origin pages by buyer and property data value", () => {
  const html = `
    <a href="/about">О проекте</a>
    <a href="/apartments">Каталог квартир</a>
    <a href="/plans">Планировки</a>
    <a href="/price">Цены и наличие</a>
    <a href="/location">Как добраться и инфраструктура</a>
    <a href="/documents/declaration.pdf">Проектная декларация PDF</a>
    <a href="/documents/project-passport.rtf">Паспорт объекта RTF</a>
  `;
  const pages = discoverRelevantPages(html, baseUrl);
  assert.equal(pages[0]?.url, "https://developer.example.org/apartments");
  assert.ok(pages.some((page) => page.url.endsWith("/plans") && page.signals.includes("layouts")));
  assert.ok(pages.some((page) => page.url.endsWith("/price") && page.signals.includes("price_inventory")));
  assert.ok(pages.some((page) => page.kind === "DOCUMENT_CANDIDATE" && page.url.endsWith(".pdf")));
  assert.ok(pages.some((page) => page.kind === "DOCUMENT_CANDIDATE" && page.url.endsWith(".rtf")));
});

test("keeps discovery same-origin and excludes unsafe, private and account routes", () => {
  const html = `
    <a href="https://other.example.org/apartments">Каталог квартир</a>
    <a href="//other.example.org/plans">Планировки</a>
    <a href="javascript:alert(1)">Планировки</a>
    <a href="mailto:sales@example.org">Ипотека</a>
    <a href="http://127.0.0.1/private">Документы</a>
    <a href="/login">Каталог квартир</a>
    <a href="/account/apartments">Квартиры</a>
    <a href="/api/apartments">Каталог квартир</a>
    <a href="/apartments">Каталог квартир</a>
  `;
  const pages = discoverRelevantPages(html, baseUrl);
  assert.deepEqual(pages.map((page) => page.url), ["https://developer.example.org/apartments"]);
});

test("deduplicates tracking variants and fragments while preserving the stronger anchor", () => {
  const html = `
    <a href="/plans?utm_source=menu#top">Планировки</a>
    <a href="/plans?utm_campaign=spring#details" title="Планировки квартир">Открыть</a>
  `;
  const pages = discoverRelevantPages(html, baseUrl);
  assert.equal(pages.length, 1);
  assert.equal(pages[0]?.url, "https://developer.example.org/plans");
  assert.equal(pages[0]?.title, "Планировки квартир");
});

test("decodes HTML entities in links and anchor text", () => {
  const pages = discoverRelevantPages(
    '<a href="/apartments?type=1&amp;sort=price">Каталог квартир &amp; цены</a>',
    baseUrl,
  );
  assert.equal(pages[0]?.url, "https://developer.example.org/apartments?type=1&sort=price");
  assert.match(pages[0]?.anchorText ?? "", /& цены/);
});

test("applies a strict candidate limit and rejects invalid limits", () => {
  const html = `
    <a href="/apartments">Каталог квартир</a>
    <a href="/plans">Планировки</a>
    <a href="/price">Цены</a>
  `;
  assert.equal(discoverRelevantPages(html, baseUrl, { maxCandidates: 1 }).length, 1);
  assert.throws(() => discoverRelevantPages(html, baseUrl, { maxCandidates: 0 }));
  assert.throws(() => discoverRelevantPages(html, baseUrl, { maxCandidates: 101 }));
});

test("does not return irrelevant links or infer facts from page markup", () => {
  const pages = discoverRelevantPages('<a href="/contacts">Контакты</a><a href="/news">Новости</a>', baseUrl);
  assert.deepEqual(pages, []);
});
