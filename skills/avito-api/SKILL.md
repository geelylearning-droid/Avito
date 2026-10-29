---
name: avito-api
description: >-
  Integrate and troubleshoot Avito Business API: listings, Messenger, orders,
  delivery, jobs, Autoload, Autoteka, Promo and Ads. Look up bundled endpoint
  schemas, choose authentication and official Ads SDKs, and check migrations.
  Use for Avito API requests and integrations, not ordinary browsing of avito.ru.
---

# Avito Business API

Use the bundled OpenAPI snapshot to find Avito operations, then verify the relevant live section when freshness matters. It contains **248 paths / 256 operations / 27 sections**, fetched from the official catalog on **2026-10-03**.

Refresh attempted on **2026-10-18**: the catalog returned HTTP 429, and browser access was blocked by the browser security policy. The bundled schema retains its original date; current endpoint changes remain unverified. Official Ads SDK revisions were rechecked on 2026-10-18 and are unchanged. See [source verification](references/sources.md).

The developer portal moved to `www.avito.ru/developers`; each section guide in `references/sections/` ends with the official changelog. Run commands from this skill directory and use targeted lookup rather than loading the full spec.

## Choose the product and client

- **Business API**: listings, Messenger, Autoload and related business operations.
- **Авито Реклама / Ads**: consider official SDKs first.
- **Авито Promo**: agency API; do not assume Ads SDK coverage.
- **Autoteka**: separate product credentials/host conventions.

## Authentication

Use OAuth2 Client Credentials for the account's own operations when declared by the endpoint. Cache tokens according to `expires_in`; refresh once on 401. For delegated access use Authorization Code only when the operation declares it and the required scopes.

Never put client IDs, client secrets or bearer tokens into chat, logs or committed files.

## Endpoint lookup — mandatory before implementation

The source skill includes helpers:

```bash
python3 scripts/lookup_endpoint.py tags
python3 scripts/lookup_endpoint.py search чат
python3 scripts/lookup_endpoint.py search --tag Продвижение
python3 scripts/lookup_endpoint.py show '/messenger/v2/accounts/{user_id}/chats'
```

Use `references/index.md` and `references/sections/<slug>.md` for section-specific integration notes. Do not guess API paths or schemas.

## Integration rules

- Business API base URL: `https://api.avito.ru`; verify operation-level servers for product-specific hosts.
- Get numeric account ID via `GET /core/v1/accounts/self` where applicable.
- Respect endpoint rate limits and `Retry-After`.
- Handle pagination according to the actual schema.
- Use RFC3339/timezones exactly as documented.
- Prefer documented replacements for deprecated operations; do not infer equivalence from version numbers alone.
- Autoload legacy methods have a published retirement schedule in the bundled docs; verify the current migration path before implementation.
- Field naming differs by API; read the request schema.
- Error response shapes are inconsistent; preserve useful diagnostic fields while redacting secrets and PII.
- Reads may use bounded retry. For writes, do not blindly retry after uncertain completion; verify outcome or use documented idempotency.

## Relevant sections for this project

Priority for the real-estate AI-avитолог:

1. Авторизация / account self.
2. Объявления / item lifecycle.
3. Автозагрузка.
4. Продвижение and CPX Promo where applicable.
5. Статистика / item metrics.
6. Messenger where permitted.
7. Тариф / tariff-composition for Недвижимость.
8. Аналитика по недвижимости / realty-reports when available.
9. Account hierarchy if the company uses multi-account structures.

Other bundled sections remain reference material and should not be wired into the product without a real business need.

## Working rules for the coding agent

- Look up the operation before composing a request.
- Distinguish confirmed official capability from inference.
- If live documentation cannot be verified, say so.
- Never invent an Avito API.
- Read-only operations can be automated at lower risk.
- Mutations require the project's autonomy/approval policy.
- Paid actions require budget guardrails, auditability and approval unless explicitly allowed by company policy.
- If credentials are absent, prepare integration code but mark live acceptance unverified.

## Provenance

This file is vendored from the user-provided `avito-api-main.zip` skill and condensed only to the parts relevant to this project. The original source bundle remains an external project input; implementation must verify current Avito documentation before production use.
