import assert from "node:assert/strict";
import test from "node:test";
import type { AvitoConfig } from "../src/integrations/avito/config.js";
import { AvitoReadOnlyApi } from "../src/integrations/avito/read-only-api.js";
import { parseAvitoAutoloadCategoryFields, parseAvitoAutoloadCategoryTree, resolveAvitoAutoloadCategorySlug } from "../src/integrations/avito/autoload-category-schema.js";
import { AvitoIntegrationError } from "../src/integrations/avito/types.js";

const config: AvitoConfig = {
  baseUrl: "https://api.avito.ru",
  clientId: "test-id",
  clientSecret: "test-secret",
  timeoutMs: 5000,
  statsMinIntervalMs: 0,
};

const tokenResponse = () => new Response(
  JSON.stringify({ access_token: "test-token", expires_in: 3600 }),
  { status: 200, headers: { "content-type": "application/json" } },
);

test("parses Avito Autoload category tree and nested map wrappers without guessing slugs", () => {
  const tree = parseAvitoAutoloadCategoryTree({
    categories: [
      { name: "Недвижимость", slug: "realty", nested: [{ subcategories: [
        { name: "Квартиры", slug: "kvartiry", nested: [{ name: "Новостройки", slug: "novostroyki" }] },
      ] }] },
      { name: "Категория без slug" },
    ],
  });
  assert.equal(tree[0]?.slug, "realty");
  assert.equal(tree[0]?.children[0]?.slug, "kvartiry");
  assert.equal(tree[0]?.children[0]?.children[0]?.slug, "novostroyki");
  assert.equal(tree[1]?.slug, undefined);
});

test("rejects malformed category tree instead of returning an empty schema", () => {
  assert.throws(() => parseAvitoAutoloadCategoryTree({ categories: {} }), AvitoIntegrationError);
});

test("parses XML field tags, allowed values and conditional dependencies", () => {
  const schema = parseAvitoAutoloadCategoryFields({
    node: { name: "Новостройки", slug: "novostroyki" },
    fields: [{
      tag: "Rooms", label: "Количество комнат", descriptions: "Число комнат",
      feed_format: ["xml", "excel"],
      content: [{
        field_type: "select", data_type: "integer", required: true, required_by_dependency: false,
        values: [{ value: "1" }, { value: "2" }],
        values_link_json: "https://api.avito.ru/autoload/catalog/rooms.json",
        values_link_xml: "https://api.avito.ru/autoload/catalog/rooms.xml",
        is_catalog: true, name_in_catalog: "rooms", values_range: { min: 1, max: 5 },
        dependencies_text: ["Показывать для квартир"],
        warnings: [{ title: "Уточнение", content: "Значение зависит от категории" }],
        dependencies: [{ action: "visible", clause: "and", pairs: [{ clause: "value", source_field_tag: "Category", values: ["Квартиры"] }] }],
      }],
    }, {
      tag: "InternalNote", label: "Служебное поле", feed_format: ["excel"], content: [], children: [{ tag: "SubField", label: "Подполе", feed_format: ["xml"], content: [] }],
    }],
  }, "novostroyki");
  assert.equal(schema.fields[0]?.tag, "Rooms");
  assert.equal(schema.fields[0]?.feedFormats.includes("xml"), true);
  assert.equal(schema.fields[0]?.content[0]?.required, true);
  assert.equal(schema.fields[0]?.content[0]?.values.length, 2);
  assert.equal(schema.fields[0]?.content[0]?.dependencies.length, 1);
  assert.equal(schema.fields[0]?.content[0]?.valuesLinkJson, "https://api.avito.ru/autoload/catalog/rooms.json");
  assert.equal(schema.fields[0]?.content[0]?.valuesLinkXml, "https://api.avito.ru/autoload/catalog/rooms.xml");
  assert.equal(schema.fields[0]?.content[0]?.isCatalog, true);
  assert.equal(schema.fields[0]?.content[0]?.valuesRange?.max, 5);
  assert.equal(schema.fields[0]?.content[0]?.warnings.length, 1);
  assert.equal(schema.fields[1]?.feedFormats.includes("xml"), false);
  assert.equal(schema.fields[1]?.children[0]?.tag, "SubField");
  assert.equal(schema.fields[1]?.children[0]?.feedFormats.includes("xml"), true);
});

test("rejects schema for a different slug and malformed required field metadata", () => {
  assert.throws(() => parseAvitoAutoloadCategoryFields({
    node: { name: "Other", slug: "other" }, fields: [],
  }, "novostroyki"), AvitoIntegrationError);
  assert.throws(() => parseAvitoAutoloadCategoryFields({
    node: { name: "Новостройки", slug: "novostroyki" }, fields: [{ label: "Без XML-тега" }],
  }, "novostroyki"), AvitoIntegrationError);
});

test("read-only API fetches category tree and exact category fields using OAuth", async () => {
  const calls: string[] = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (url.endsWith("/token")) return tokenResponse();
    if (url.endsWith("/autoload/v1/user-docs/tree")) {
      return new Response(JSON.stringify({ categories: [{ name: "Квартиры", slug: "kvartiry" }] }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    }
    if (url.endsWith("/autoload/v1/user-docs/node/novostroyki/fields")) {
      return new Response(JSON.stringify({ node: { name: "Новостройки", slug: "novostroyki" }, fields: [
        { tag: "Rooms", feed_format: ["xml"], content: [] },
      ] }), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error("unexpected request " + url);
  };
  const api = new AvitoReadOnlyApi(config, fakeFetch);
  const tree = await api.autoloadCategoryTree();
  const fields = await api.autoloadCategoryFields("novostroyki");
  assert.equal(tree[0]?.slug, "kvartiry");
  assert.equal(fields.fields[0]?.tag, "Rooms");
  assert.deepEqual(calls, [
    "POST https://api.avito.ru/token",
    "GET https://api.avito.ru/autoload/v1/user-docs/tree",
    "GET https://api.avito.ru/autoload/v1/user-docs/node/novostroyki/fields",
  ]);
});

test("category slug is validated before any network request", async () => {
  let calls = 0;
  const fakeFetch: typeof fetch = async () => { calls += 1; return tokenResponse(); };
  const api = new AvitoReadOnlyApi(config, fakeFetch);
  await assert.rejects(() => api.autoloadCategoryFields("../invalid"), AvitoIntegrationError);
  assert.equal(calls, 0);
});


test("resolves exact Avito category breadcrumbs and rejects ambiguous or guessed matches", () => {
  const tree = parseAvitoAutoloadCategoryTree({
    categories: [
      { name: "Недвижимость", slug: "realty", nested: [{ subcategories: [
        { name: "Квартиры", slug: "flats", nested: [{ subcategories: [
          { name: "Новостройки", slug: "newbuilds" },
        ] }] },
      ] }] },
      { name: "Другое", slug: "other", nested: [{ subcategories: [
        { name: "Квартиры", slug: "other-flats" },
      ] }] },
    ],
  });
  assert.equal(resolveAvitoAutoloadCategorySlug(tree, ["Недвижимость", "Квартиры", "Новостройки"]), "newbuilds");
  assert.throws(() => resolveAvitoAutoloadCategorySlug(tree, ["Квартиры"]), AvitoIntegrationError);
  assert.equal(resolveAvitoAutoloadCategorySlug(tree, ["Недвижимость", "Квартиры"]), "flats");
  assert.throws(() => resolveAvitoAutoloadCategorySlug(tree, ["Недвижимость", "Новостройки"]), AvitoIntegrationError);

  const duplicateTree = parseAvitoAutoloadCategoryTree({
    categories: [
      { name: "Недвижимость", slug: "realty-a", nested: [{ flats: [{ name: "Квартиры", slug: "flats-a" }] }] },
      { name: "Недвижимость", slug: "realty-b", nested: [{ flats: [{ name: "Квартиры", slug: "flats-b" }] }] },
    ],
  });
  assert.throws(() => resolveAvitoAutoloadCategorySlug(duplicateTree, ["Недвижимость", "Квартиры"]), AvitoIntegrationError);
});


test("read-only API resolves exact category path before fetching fields", async () => {
  const calls: string[] = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("/token")) return tokenResponse();
    if (url.endsWith("/autoload/v1/user-docs/tree")) {
      return new Response(JSON.stringify({
        categories: [{ name: "Недвижимость", slug: "realty", nested: [{ flats: [
          { name: "Квартиры", slug: "flats", nested: [{ newbuilds: [
            { name: "Новостройки", slug: "newbuilds" },
          ] }] },
        ] }] }],
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (url.endsWith("/autoload/v1/user-docs/node/newbuilds/fields")) {
      return new Response(JSON.stringify({
        node: { name: "Новостройки", slug: "newbuilds" }, fields: [],
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error("unexpected request " + url);
  };
  const api = new AvitoReadOnlyApi(config, fakeFetch);
  const fields = await api.autoloadCategoryFieldsByPath(["Недвижимость", "Квартиры", "Новостройки"]);
  assert.equal(fields.node.slug, "newbuilds");
  assert.ok(calls.some((url) => url.endsWith("/autoload/v1/user-docs/node/newbuilds/fields")));
});

test("read-only API does not fetch a schema for an incomplete category path", async () => {
  const calls: string[] = [];
  const fakeFetch: typeof fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("/token")) return tokenResponse();
    if (url.endsWith("/autoload/v1/user-docs/tree")) {
      return new Response(JSON.stringify({
        categories: [{ name: "Недвижимость", slug: "realty", nested: [{ flats: [
          { name: "Квартиры", slug: "flats" },
        ] }] }],
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    throw new Error("category fields endpoint must not be called");
  };
  const api = new AvitoReadOnlyApi(config, fakeFetch);
  await assert.rejects(() => api.autoloadCategoryFieldsByPath(["Квартиры"]), AvitoIntegrationError);
  assert.equal(calls.some((url) => url.includes("/node/") && url.endsWith("/fields")), false);
});
