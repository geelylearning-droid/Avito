# Avito Autoload category schema integration

## Purpose

Use Avito's read-only Autoload documentation endpoints to discover the current category tree and retrieve the fields for one explicitly selected category. This avoids maintaining a guessed static list of XML tags.

## Contract evidence

The endpoint paths and response shapes are described in the Avito Autoload API Swagger snapshot bundled by the independent `elchin92/avito-mcp` project:

- [Autoload API domain wrapper](https://github.com/elchin92/avito-mcp/blob/main/src/domains/autoload.ts)
- [Autoload Swagger snapshot](https://github.com/elchin92/avito-mcp/blob/main/swaggers/autoload.json)

The relevant documented operations are:

- `GET /autoload/v1/user-docs/tree` — category tree (`APICategoryTreeOut`, root `categories`).
- `GET /autoload/v1/user-docs/node/{node_slug}/fields` — category field metadata (`APIFieldsOut`, `node` and `fields`).

Field metadata includes the XML/Excel feed formats, XML tag, Russian label, description, field data/input types, required flags, allowed values and conditional dependencies. Catalog links and warnings are retained in each field's raw metadata.

## Implementation

- `AvitoReadOnlyApi.autoloadCategoryTree()` fetches and parses the category tree.
- `AvitoReadOnlyApi.autoloadCategoryFields(nodeSlug)` validates the supplied slug, URL-encodes it, fetches the category schema and verifies the returned node slug matches the requested slug.
- `AvitoReadOnlyApi.autoloadCategoryFieldsByPath(exactPath)` resolves a complete, exact category breadcrumb from the fetched tree, then fetches fields. Partial paths, missing paths, duplicate matches and nodes without a retrievable slug fail closed; no fuzzy name matching is used.
- `autoload-category-schema.ts` converts the response to typed read-only structures while preserving raw field/category metadata for later mapping.
- `feedFormats` indicates whether a field supports XML. Consumers must not treat Excel-only fields as XML tags.
- Both endpoints are registered as read-only, non-financial operations. No profile updates, feed uploads, publishing, or other mutations are enabled by this work.

## Safety and limitations

- Category selection is explicit. The integration does not guess that a similarly named category is the correct real-estate subcategory.
- This is contract parsing and retrieval plumbing, not an XML exporter or a complete dependency-aware validator.
- Required-by-dependency fields cannot be treated as unconditionally required. The actual dependency rules must be evaluated against the selected values.
- Catalog URLs, allowed values, warnings and nested child fields must be handled before claiming full schema coverage.
- No live Avito account request was made for this implementation; tests use deterministic fixtures. Account credentials, scope, category entitlement and live response shape remain unverified.
- A successful schema response does not prove that a feed will be accepted or that an ad will be published.
