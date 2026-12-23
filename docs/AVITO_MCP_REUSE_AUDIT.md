# Avito MCP reuse audit and integration direction

**Reference repository:** [elchin92/avito-mcp](https://github.com/elchin92/avito-mcp)  
**Reviewed source revision:** `047b21e6b787c88313255b86e44279f6eb5d1de0` (default branch `main`)  
**Published package:** `avito-mcp@2.1.1`  
**License:** MIT. Reuse, modification and commercial distribution are permitted subject to retaining the copyright/license notice and disclaimer in copies or substantial portions.

## Decision

Use Avito MCP as the primary implementation reference and preferred reusable Avito API integration layer. Do not design or implement API wrappers from scratch when a suitable, documented operation already exists there.

Content Studio remains the product/application layer. It owns real-estate workflows, buyer qualification, copy generation, analytics interpretation, promotion decisions, approval policies, batch orchestration and durable business records. Avito MCP supplies the Avito-facing API operations and mature transport/tool infrastructure.

Before replacing any existing adapter, prove the integration boundary with an offline MCP-client gateway and fixtures. Preserve the existing `AvitoPort`/application dependency direction; application modules must not depend directly on raw Avito JSON or MCP tool names.

## What the reference contains

The repository documents **148 tools across 18 Avito API specifications**:
- 138 API-operation tools;
- 3 local/convenience tools;
- 7 meta/operations tools.

There are 18 Swagger-backed domain modules plus local webhook/meta modules. Each API domain has a declarative TypeScript registration file; the bundled Swagger/OpenAPI documents are the upstream contract reference. `src/core/tool-factory.ts` centralizes request construction, validation, Profile_id injection, policy, dry-run, confirmation, idempotency, retries, cancellation and response formatting.

### API domains and operation counts

| Domain | Tools | Content Studio relevance |
|---|---:|---|
| Messenger | 13 | Core: buyer chats, message history, sending, images, read state, webhooks |
| Items/listings | 11 | Core: listing inventory/details, price, views, contacts, statistics, spend |
| Autoload | 17 | Core: category metadata, feeds, profile, uploads, reports, item-ID mapping |
| Promotion | 7 | Core: promotion suggestions, forecasts, orders and status |
| CPA | 11 | High: charged calls/chats, call recordings, balances and disputes |
| CPA auction | 2 | High: read and update auction bids |
| CPA target action | 5 | High: read/manage target-action promotion settings |
| Calltracking | 3 | High: calls and recordings |
| Account hierarchy | 5 | Useful: company employees, account/listing relationships |
| Reviews | 4 | Useful: reputation monitoring and public replies |
| Messenger discounts | 5 | Optional: discount offers in chats |
| TRX promotion | 3 | Optional: promotion/commission operations; verify product applicability |
| User/account | 3 | Useful: account identity, balance and operation history |
| Authorization | 3 | Infrastructure only; keep secrets hidden |
| Tariffs | 1 | Useful for account/product eligibility |
| Orders | 12 | Mostly e-commerce logistics; not MVP |
| Delivery | 31 | E-commerce logistics; not MVP |
| Stock | 2 | E-commerce stock management; not MVP |

The 45 Orders/Delivery/Stock tools are not part of the new-build real-estate MVP. Excluding them leaves 93 API operations plus 10 local/meta tools; this is a capability inventory, not a target to enable everything. Select by real-estate workflow and account entitlement.

## Architecture worth reusing

1. **Swagger → domain module → registry.** The OpenAPI specification is kept with the code; each domain exposes declarative operations through one shared factory. A registry change is small and new API coverage does not require a separate transport implementation.
2. **Shared Avito client.** OAuth token lifecycle, Profile_id injection, bounded timeouts, retry rules, rate-limit observation/throttling, cancellation and structured error handling are centralized.
3. **Risk classification.** Every tool is classified as `read`, `write`, `public`, `money` or `sensitive`. Read-only/guarded/full-access modes, allow/deny lists and tool visibility are separate from runtime confirmation.
4. **Dry-run and action confirmation.** Mutations can produce previews and pending actions. Policy is re-evaluated at execution time.
5. **Idempotency and uncertain-outcome handling.** A repeated key with identical arguments replays a result; a key reused with different arguments conflicts. If a mutation was dispatched but the response is lost, the operation is held for reconciliation instead of being blindly repeated.
6. **Rate-limit state and observability.** The latest upstream rate-limit snapshots are visible to the operator.
7. **Webhook receiver and event interface.** Messenger webhook events can trigger an external workflow. The reference implementation uses a bounded in-memory buffer and optional JSONL logging; it explicitly is not the durable source of truth.
8. **Manifest, resources and workflow prompts.** The tool manifest, active configuration, pending actions, rate limits and webhook events are introspectable. Built-in prompts describe useful sequences such as daily reporting, unread-chat triage and promotion preparation.
9. **Offline demo and contract tests.** The demo uses fictional data and no Avito network calls. The OpenAPI contract test compares registered tool paths and input schemas with bundled Swagger documents; separate tests cover transport, safety, confirmation, idempotency, rate limits, webhooks and protocol behavior.

## Important boundaries — do not mistake tools for the product

The reference README explicitly says the AI model is supplied by the MCP client and that automatic replies and scheduled reports require a separate agent or scheduler. MCP prompts are instructions for a client; they do not execute workflows by themselves.

Therefore Avito MCP does **not** supply our real-estate decision algorithms:
- it can read chats and send messages, but it does not implement our lead qualification, CRM stages, response policy or buyer-specific answer logic;
- it can read statistics and costs, but it does not decide which listing has acceptable CPQL or conversion;
- it can fetch promotion forecasts and change bids/orders, but it does not implement our portfolio budget optimizer or profitability policy;
- it can publish/update feeds, but it does not create our ЖК passport, generate our copy, perform our editorial acceptance or decide what is ready to publish.

Those capabilities belong in the existing Content Studio application/domain layers.

Other explicit limits:
- API method availability depends on the Avito account's permissions and OAuth scopes.
- The offline demo proves the local MCP call path, not live-account entitlement or every endpoint's production behavior. The optional live smoke script is read-only and requires explicit production opt-in.
- The two-call MCP confirmation flow is not, by itself, proof of human approval; the reference safety documentation says an agent with both calls can confirm its own action.
- `dryRun` previews a mutation; it does not reserve an action or prove the live account is permitted to execute it.
- Webhook buffering is not durable business-event storage.

## Recommended integration into Content Studio

### Preferred technical route

First evaluate the published `avito-mcp@2.1.1` package as an internal stdio MCP sidecar, called only through a typed application gateway. This avoids copying 148 low-level handlers and gives us a clean upstream update path. The current application already targets Node.js 22.13+, compatible with the package's Node.js 22.12+ requirement.

The application gateway should:
- own the child-process/client lifecycle and health checks;
- expose typed methods to application services, not arbitrary tool invocation to the UI or model;
- use a strict per-capability allowlist and read-only mode for the first integration;
- pass Avito credentials only through private process environment/configuration;
- map MCP responses into our existing typed application contracts;
- retain source IDs, timestamps, account identity, pagination completeness and error provenance;
- never expose secrets, raw tokens or unnecessary buyer PII to generation prompts.

If the sidecar boundary proves operationally unsuitable, the fallback is to vendor/adapt only the required MIT-licensed core/domain modules while retaining the license notice. Do not independently recreate their request pipeline.

### Keep our existing product safeguards

Do not replace the Content Studio's application-level execution and approval architecture with MCP's confirmation prompt alone. Our L3 approval, action plans, budget envelopes, concurrency-safe reservations, execution journal, reconciliation gates and uncertain-outcome handling remain authoritative. MCP's dry-run, idempotency and transport protections can be retained as a second technical layer where they do not conflict.

Do not enable mutations merely because the MCP tool exists. Keep the existing operation evidence/entitlement gate until the agency account, OAuth scopes, endpoint behavior and reconciliation path are accepted.

### Capability adoption order

1. **Read-only foundation:** account identity; listing inventory/details; listing statistics and spend; current promotion settings/forecasts; Autoload category tree/fields/profile/reports. Replace duplicate low-level adapters only after parity tests.
2. **Buyer conversations:** chat list/history and webhook ingestion. Persist events durably in our PostgreSQL model, deduplicate deliveries, associate chats with listings and CRM records, produce draft replies. Sending remains an approved action.
3. **Listing operations:** feed/profile/report operations and listing status/price reads. Keep XML serialization, deterministic feed IDs, publication readiness and per-lot reconciliation in Content Studio.
4. **Promotion control:** ingest bid/forecast/spend data into existing analytics and promotion modules; calculate decisions using our CPQL, cohort and portfolio rules; execute paid changes only after application preflight and approval; reconcile actual charges/results.
5. **Account operations:** hierarchy, tariffs, reviews and relevant calltracking/CPA data where enabled by the agency account.
6. **Optional domains:** messenger discounts and TRX promotion only after a concrete business use case. Do not import e-commerce orders, delivery or stock into the real-estate MVP.

## Verification required before calling the integration ready

- Offline gateway tests against a fake MCP server and the reference demo; zero Avito network calls.
- Contract tests for each adopted tool name/schema and normalized application result.
- Read-only capability acceptance with the agency account, only after explicit owner authorization.
- Separate approval and reconciliation tests for each mutation class.
- Webhook duplicate/retry/out-of-order tests and durable persistence.
- Rate-limit, pagination, incomplete-data and account-permission tests.
- CI, security scan and a documented rollback path.

## Offline gateway prototype added

The project now pins `avito-mcp@2.1.1` as a dependency and contains `src/integrations/avito/mcp-sidecar.ts`. This starts the sidecar over stdio, performs MCP initialization, lists tools with pagination, and exposes only an explicit read-only allowlist to application code. The sidecar is forcibly configured with `AVITO_MCP_MODE=read_only` and the same allowlist; caller-supplied environment values cannot loosen that policy. No generic arbitrary-tool execution method is exposed.

Offline verification consists of:
- fake MCP stdio server tests for initialize, tools/list, structured read results and local mutation denial;
- `npm run avito:mcp:check`, which runs the installed package's `--health` command with credentials removed and confirms its read-only posture without contacting Avito;
- CI runs this health check and the ordinary test suite.

Two typed application adapters are now added:
- `AvitoMcpReadClient` provides typed application-facing calls for account identity/balance, listing list/details/analytics, buyer chat list/history, VAS price lookup, and Autoload category/profile/report reads. It parses either MCP `structuredContent` or the reference server's JSON text response.
- `AvitoMcpInventorySource` maps `items_get_items_info` through that facade into the existing `InventorySource` contract, validates the API's `meta.pages` pagination and listing IDs, and preserves each raw listing record.
- `AvitoMcpStatsSource` reuses the existing statistics normalization and `AvitoStatsSource` contract, with bounded pagination and filtering to the requested listing IDs.
- `AvitoMcpVasPriceSource` maps the MCP VAS read response to the existing normalized VAS price contract, validating account identity, requested item IDs, service slugs, sticker metadata and kopeck/ruble amounts.
- `AvitoMcpAutoloadSchemaSource` maps `autoload_user_docs_tree` and `autoload_user_docs_node_fields` into the existing category schema parser. It resolves categories only by the exact full path; ambiguous or missing paths fail closed.

Regression tests run both paths through the real stdio gateway using fictional inventory and category metadata. The existing direct Avito adapter is not replaced until parity and error-behavior checks are complete.

This remains an offline integration prototype, not a production account connection. The real Avito API is still not called; a fictional tool response is used only in gateway tests. Next adapters: Autoload schema/reports and buyer-chat reads, followed by listing statistics, all preserving current application contracts and provenance.

**Current status:** the package and offline gateway prototype are added on the integration branch. No live Avito API call has been made, no OpenAI API has been called, and no deployment/publication has occurred.


## Implementation checkpoint — 2026-12-23

The branch now contains the pinned `avito-mcp@2.1.1` dependency, stdio sidecar, typed read facade, and four read adapters (inventory, statistics, Autoload schema, VAS prices), with fake-server regression tests. The package check script also verifies the installed package's offline health response and real MCP initialize/tools/list handshake with credentials removed.

**Do not describe the MCP integration as connected to the running Content Studio yet.** The current server composition root (`scripts/content-studio-server.ts`) still constructs `AvitoReadOnlyApi` and uses it for the CPX-bid and VAS-price endpoints. The MCP adapters are currently tested integration components, not the active runtime transport. No parity-based transport switch or server lifecycle management has been completed.

Verified upstream contracts at reference revision `047b21e6b787c88313255b86e44279f6eb5d1de0` for the listing, analytics, VAS, account, and Autoload tools. In particular, `items_get_items_info` accepts `page`, `per_page`, `status`, `category`, and `updatedAtFrom`; `items_post_vas_prices` accepts `itemIds` and optional `userId`; and `items_post_item_analytics` uses the documented camelCase body fields plus optional `user_id`.

The latest branch head checked during this audit was `a3edc0e6dd81fde90fb3809e41687d6fe4e4c669`. Its GitHub Actions CI and Security scan both completed successfully. This confirms the branch's automated checks, not live Avito account access or runtime cutover.

### Next implementation gate

1. Add contract tests against the pinned package's actual tool manifest/schema, not only a hand-written fake server.
2. Normalize each MCP response into the existing application port and prove parity with current Avito adapters using fixtures.
3. Add a managed runtime lifecycle with explicit startup/shutdown and safe failure behavior.
4. Only then propose a separately gated, owner-authorized read-only account acceptance. Until that authorization, no Avito account calls are permitted.


### Contract finding — item-level statistics

The pinned `items_post_item_analytics` schema does **not** declare an `itemIds` input. It supports account-level date range, metrics, grouping, pagination, optional category/employee filters, and sorting. The current `AvitoMcpStatsSource` therefore pages account analytics and filters requested item IDs locally. This is not equivalent to the existing per-listing source contract for large accounts and must not be switched into production sync until a safe, documented item-scoped route is established (or an explicit bounded account-wide strategy is designed and approved). Do not smuggle `itemIDs` into the passthrough filter: the upstream tool schema documents only `categoryIDs` and `employeeIDs`, and acceptance by Zod passthrough is not proof the Avito API supports it.

The offline package check now validates key input-schema properties and required fields in addition to the package health and MCP handshake. This catches tool-name-preserving schema drift before a transport cutover.


### Messenger read-path implementation checkpoint — 2026-12-23

The application-facing `AvitoMcpReadClient` now exposes read-only chat discovery, chat detail lookup, and paginated message-history retrieval using the pinned upstream contracts:

- `messenger_get_chats_v2`: offset-based inbox listing (limit 1–100, offset 0–1000; optional listing/type/unread filters).
- `messenger_get_chat_by_id_v2`: details for one known chat ID.
- `messenger_get_messages_v3`: newest-first message history (limit 1–100, offset 0–1000).

Focused tests assert exact argument mapping and verify that the chat read path invokes no send, mark-as-read, subscribe, or delete operation. The offline package handshake now checks the chat-detail schema as well.

**Scope is intentionally limited:** this is a repository-level read adapter, not yet CRM ingestion or a live inbox. It does not persist buyer messages, mark chats read, register webhooks, or send replies. Do not persist message bodies or phone numbers. Before a durable conversation reference is written, reuse the existing keyed HMAC delivery-evidence mechanism and append-only `execution_audit_log`; do not introduce a parallel event store. Account-level Real Estate entitlement and main-account authorization remain unverified, so no live Avito request is permitted in this milestone.


### Conversation-to-listing association checkpoint — 2026-12-23

Added `AvitoMcpConversationSource` and a privacy-safe chat-summary normalizer on top of the read-only MCP facade.

- Reads the documented `chats[]` collection and maps the chat's `context.value.id` to the external Avito item ID.
- Resolves the internal listing UUID only through an injected exact external-item-ID lookup; no title or fuzzy matching.
- Converts the provider chat ID to the existing keyed HMAC reference before exposing the summary.
- Keeps only chat timestamps, context type, external item/listing identity and last-message metadata (provider message ID, direction, type, timestamp). Drops participant names/IDs, profile URLs, listing title, message content and phone numbers.
- Explicitly returns `crmPersonMatch: UNRESOLVED`. Avito's participant identifier is not the CRM `personKey`; matching by name, phone-like text or guessed identity is prohibited. A future CRM identity bridge must be an explicit, authorized mapping source with its own provenance.

Offline tests cover exact listing mapping, missing IDs, invalid timestamps, page argument forwarding, and PII/body omission. This is a safe association candidate, **not yet CRM persistence or an inbox UI**. The CRM `lead_events` table remains sales-funnel events and is not repurposed as a conversation store. No new table, webhook, OAuth flow, live account call, or outbound action was added.


### Message-history observation and CRM boundary checkpoint — 2026-12-23

Implemented a read-only, page-based message-history ingestion slice using the existing immutable `execution_audit_log`:

- `AvitoMcpMessageObservationSource` reads one `messenger_get_messages_v3` page and appends one `AVITO_CHAT_MESSAGE_OBSERVED` audit fact per message.
- Message and conversation identifiers are separately HMACed with the dedicated server-side key; the message HMAC is scoped to the conversation HMAC. Deterministic event UUIDs make retries idempotent through the existing Postgres `appendAuditEvent` conflict-and-compare contract.
- Persisted payload contains only keyed references, optional exact listing IDs, direction, content type, provider timestamp and source label. It excludes message bodies, quoted text, attachments/URLs, names, phone numbers, participant IDs and raw provider IDs.
- The adapter does not mark chats read, send messages, register webhooks, or create/update CRM `lead_events`. A message observation is not a CRM CONTACT and does not establish a `personKey`.
- Exact listing association is carried only when the caller provides an exact internal listing lookup result; no fuzzy match or inference is performed.

Offline tests cover body/PII omission, invalid message records, page argument forwarding, event retry identity and the no-CRM-stage boundary. This remains an offline-tested adapter; no account or database connection has been exercised. Runtime composition, scheduled incremental sync, checkpoint/watermarking, provider entitlement, and live account authorization remain future gates. In particular, do not claim a durable inbox is ready: the append-only audit log is evidence storage, not a query-optimized conversation UI or CRM contact store.


### Independent conversation infrastructure — CRM-deferred architecture — 2026-12-23

**Architecture correction:** the earlier audit-event-only proposal and the interim `AVITO_CHAT_MESSAGE_OBSERVED` event adapter are superseded. The durable message body belongs in the encrypted conversation store, not `execution_audit_log`; the duplicate event adapter has been removed. The sync service now calls the canonical persistence adapter directly.

Owner direction: CRM is still under development. The Avito conversation layer must be completed independently now; it must not import CRM schemas, require `personKey`, write `lead_events`, or block inbox ingestion on a future CRM identity bridge.

This checkpoint supersedes the earlier Messenger note that recommended using only `execution_audit_log` and not persisting message bodies. The audit log remains an immutable evidence journal; it is not the conversation store. Conversation history has its own purpose-built PostgreSQL model.

Implemented on the integration branch:

- Migration `0068_avito_conversations.sql`: conversations, messages, per-account sync state/lease and sync-run history.
- Migrations `0069` and `0070`: complete AES-GCM envelope metadata for encrypted provider chat/message IDs and strict all-or-none nonce/tag/key-version constraints. Legacy rows with absent envelopes remain explicitly non-decryptable; new writes always persist complete envelopes.
- `avito-conversation-storage.ts`: independent storage contracts, AES-256-GCM value encryption/decryption, keyed message-body fingerprints, record validation, and a future identity-link port that is not backed by CRM.
- `PostgresAvitoConversationStore`: durable idempotent chat/message writes, paginated encrypted conversation/message reads, conflict detection, per-account fenced sync leases, lease renewal, success/failure watermarks and durable sync-run counters.
- `readAvitoConversationMessages`: a bounded application-level decryption boundary for message content. It returns message content but deliberately does not expose raw provider message IDs or buyer identity. HTTP authorization and UI composition remain separate.
- `persistAvitoConversationPage`: deterministic conversation/message identities, exact listing resolution, encrypted provider IDs and encrypted message content. It does not retain participant identity, names, phone numbers, profile URLs or raw provider IDs in plaintext.
- `AvitoConversationSyncService`: offline-testable read-only coordinator with bounded pagination, lease fencing, per-chat failure isolation, partial-run reporting and idempotent persistence.
- `avito-conversation-crypto-config.ts`: fail-closed loading of separate HMAC and AES-256 keys plus key version from private runtime environment variables. No ephemeral/generated fallback keys are permitted.

Data boundaries:
- Avito conversation identity is scoped by Avito account and keyed HMAC; message identity is separately keyed and scoped to the conversation.
- Provider chat/message IDs and message content are encrypted at rest with AES-256-GCM. The database stores ciphertext, nonce, authentication tag and key version. Encryption uses record-bound authenticated associated data so ciphertext cannot be moved between conversation/message rows. HMAC body fingerprints use the dedicated HMAC key, not the encryption key, and support retry deduplication without storing plaintext hashes of potentially guessable message text.
- Listing association is made only from the exact Avito `context.value.id` and an injected exact external-item-ID resolver. Conflicting later listing associations fail closed.
- There is deliberately no buyer/person identity, CRM stage, qualification, lead event or cross-system match. Future CRM integration will consume an explicit `FutureIdentityLinkPort` after the CRM's own identity contract is ready.
- The sync coordinator uses only `listChats` and `chatMessages`; no send, mark-as-read, delete, subscribe/webhook mutation, or live Avito account operation is enabled.

Verification added:
- Offline tests cover encrypted round trips, key separation/config validation, message body and identifier encryption, PII omission from plaintext records, deterministic retry identities, lease contention, sync-run lifecycle, and a fake-client end-to-end sync.
- Disposable PostgreSQL migration-chain acceptance now checks migrations 0068–0070, encrypted identifier envelope persistence, partial-envelope constraint rejection, message deduplication, and lease ownership/renewal/finalization.

Not yet complete / not to be represented as production-ready:
- No runtime scheduler or webhook receiver is wired to the sync service.
- No HTTP inbox API/UI, media download pipeline, retention/deletion policy, or key rotation/re-encryption job exists yet. The database read port and controlled application decryption service are implemented, but are not exposed over HTTP.
- Provider message content is encrypted as a whole JSON content object; downstream consumers must decrypt only in a controlled service boundary and must never pass raw content directly into a model.
- The upstream chats/messages API uses bounded offset pagination (0–1000). A saturated final page is marked PARTIAL; this implementation does not claim complete archival history beyond provider pagination limits.
- No live Avito account call, CRM integration, outbound reply, or OpenAI API request was performed.


### Incremental message-history synchronization — 2026-12-23

- The sync coordinator uses the upstream newest-first message ordering and compares HMAC-derived provider message references against the newest 100 locally persisted messages for the conversation.
- It fetches pages until the first persisted overlap, then persists only messages newer than that overlap. Repeated runs therefore avoid rewriting/re-encrypting the full conversation history.
- The provider API caps the offset at 1000. A conversation with more than the accessible history window remains a bounded/partial import; the sync reports `MESSAGE_HISTORY_LIMIT_REACHED` instead of claiming complete history.
- This remains read-only ingestion. No webhook registration, chat read-state mutation, outbound message, CRM match or OpenAI API call is involved.


### Durable Avito webhook inbox and retry worker — 2026-12-23

The pinned upstream Messenger Swagger and `avito-mcp` receiver were inspected before designing the event contract:

- Avito webhook deliveries use an envelope with `id`, `version`, `timestamp`, and `payload.type/value`. The message value documents `chat_id`, `user_id` (the subscribed account), `author_id`, `item_id`, `id`, `created`, `type`, and message `content`.
- The upstream receiver documents that the protocol has **no signature header**; its authentication mechanism is a high-entropy secret in the registered URL path. It also documents an empty `{}` verification ping and a 2-second response deadline.
- Do not invent an HMAC signature-header check. The future ingress route must validate the configured path secret in constant time, bound request size/time, acknowledge the empty verification ping without queueing it, and keep the registered URL private.
- The upstream receiver's default event store is a bounded in-memory ring buffer; its optional JSONL log stores normalized metadata rather than the raw message payload. That is not our durable source of truth.

Content Studio now has:
- `avito_webhook_inbox`: PostgreSQL durable inbox, unique by Avito account + keyed event reference, with encrypted original envelope and safe searchable metadata.
- Event identity and conversation references use HMAC; the payload fingerprint detects a provider event ID reused with different content.
- `PostgresAvitoWebhookInboxStore`: idempotent accept, concurrent `SKIP LOCKED` batch claims, expiring leases, completion and retry/dead-letter transitions.
- `AvitoWebhookInboxWorker`: decrypts only after claim, invokes an injected handler, stores only a bounded error code, uses bounded exponential backoff (8 attempts by default), renews active event leases, and limits batch claims to configured concurrency (5 by default).
- Synthetic tests cover payload privacy, authenticated encryption, duplicate delivery, conflicting event IDs, registration probe, malformed payloads, retry schedule and worker acknowledgement.

The HTTP ingress is now mounted in the Content Studio server before its operator Basic Auth gate. It is inert unless an operator explicitly configures `AVITO_WEBHOOK_SECRET`; when enabled it requires PostgreSQL, a shared conversation HMAC key and a dedicated 32-byte encryption key. The route uses the documented secret path, constant-time comparison, a 1 MB body cap, a one-second body deadline and a 15 ms minimum response. A valid event is acknowledged with HTTP 200 only after the durable inbox insert (or idempotent duplicate check); a persistence failure returns HTTP 503 rather than claiming acceptance. The empty `{}` registration probe is acknowledged without queueing.

This is still not an active Avito subscription. The route does not register itself with Avito, and no scheduler or conversation-specific event handler is wired yet. Reverse-proxy access logs must redact the secret-bearing request path before public activation. No webhook was registered, no live delivery was sent, and no CRM or outbound message action was used.


### Webhook-to-conversation synchronization handler — 2026-12-23

- Added `AvitoWebhookConversationHandler` as the application handler for one decrypted inbox event.
- It validates the event's Avito account and HMAC conversation reference against the durable inbox metadata, then reads only the addressed chat through the read-only Messenger history endpoint.
- It uses the same conversation/message HMAC identity helpers and the same encrypted conversation persistence adapter as polling sync, so webhook-driven and polling-driven ingestion converge on one conversation/message record set.
- It confirms that the webhook's message ID is visible in read-only history before acknowledging the queue event. If Avito has not exposed it yet, the handler fails safely so the durable inbox worker can retry. Out-of-order events search past the latest overlap rather than silently skipping the target.
- Exact `item_id` is used only to resolve an internal listing through the injected resolver. No participant-to-CRM identity matching, CRM write, message send, chat-read mutation or webhook registration is part of this handler.
- Offline tests cover exact account/chat/listing mapping, repeated delivery, identity mismatch, unsupported event types and eventual message visibility.


### Webhook worker lease and concurrency hardening — 2026-12-23

- Added per-event lease renewal while a handler is running. A worker that loses its lease does not acknowledge or reschedule the event; the new owner/recovery path can reclaim it.
- Batch claims are capped by worker concurrency so queued-but-not-started events do not consume expiring leases.
- Events are processed concurrently only up to the configured cap; each event retains its own lease and idempotent completion/retry transition.
- Offline tests cover lease renewal during a long-running handler and that a requested batch larger than the configured concurrency does not over-claim.


### Composed conversation worker and supervised scheduler — 2026-12-23

- `AvitoWebhookConversationWorker` composes the durable inbox worker with the exact-chat conversation handler. Decrypted payloads are passed directly to the handler; the runtime does not need to understand Avito envelope details.
- `AvitoWebhookConversationScheduler` provides explicit-start, single-flight polling, bounded batch size, graceful stop/wait, and a health/status snapshot containing counts and a fixed error code only.
- The scheduler is not instantiated or started by the Content Studio server yet. This keeps live Avito reads disabled until an authorized account connection and owner-approved activation are available.


### Webhook ingress environment contract (not populated or activated)

When the owner later authorizes webhook activation, the Content Studio process expects:

- `AVITO_WEBHOOK_SECRET`: URL-safe random secret, at least 32 bytes; it becomes the final URL path segment and must never be logged.
- `AVITO_WEBHOOK_PATH`: optional absolute path prefix; default `/avito/webhook`.
- `AVITO_CONVERSATION_HMAC_KEY`: shared HMAC key (at least 32 bytes) used consistently by polling and webhook ingestion.
- `AVITO_CONVERSATION_ENCRYPTION_KEY_BASE64`: canonical Base64 encoding of exactly 32 random bytes for AES-256-GCM.
- `AVITO_CONVERSATION_ENCRYPTION_KEY_VERSION`: optional non-secret key version label; default `v1`.

Setting the webhook secret without PostgreSQL or either cryptographic key fails startup. No values are committed to the repository. Before activation, the public HTTPS route and reverse-proxy access-log redaction must be verified; Avito subscription registration remains a separate, owner-approved operation.

### Webhook acknowledgement and authentication boundary — 2026-12-23

- The Avito Messenger webhook OpenAPI description requires the receiver to answer HTTP 200 within 2 seconds and documents a registration verification request with an empty JSON body. It documents the callback URL and payload envelope, but does not document a callback signature header or a provider-issued callback authentication mechanism. Reference: Avito API catalog specification, POST /messenger/v3/webhook: https://gist.github.com/dialapus/7949225cfd406cd8250762de524c151b (lines 8769–8859).
- The configured path secret is therefore an application-owned shared-secret guard, not an Avito-defined authentication scheme. Keep this distinction explicit in code and operational documentation. Do not claim cryptographic sender authentication from the webhook payload alone.
- Ingress now budgets its acknowledgement below the documented 2-second ceiling: bounded body read plus bounded durable inbox write. If persistence does not finish before the deadline, it returns 503 rather than falsely acknowledging acceptance. The insert may complete after the timeout; the stable event key and payload fingerprint make a provider retry safe.
- The empty registration probe is acknowledged without inserting an inbox row. Invalid path secrets are acknowledged uniformly without accepting data.
- No live subscription request or production callback test was performed.
### Per-conversation webhook refresh serialization — 2026-12-23

- `AvitoWebhookConversationHandler` now serializes refreshes by `accountId + conversationRefHash` within one process. Different conversations remain concurrent; simultaneous events for the same conversation no longer launch overlapping history reads in that process.
- This is an in-process single-flight queue, not a distributed lock. If the webhook worker is deployed with multiple replicas or multiple independent worker instances, a PostgreSQL-backed conversation lease/advisory-lock layer is still required to guarantee cross-process serialization. Do not describe the current change as a global ordering guarantee.
- Retries and out-of-order events remain safe through message HMAC identity, encrypted message storage, and idempotent upserts; the handler refreshes the addressed conversation from read-only provider history rather than applying webhook message bodies as canonical state.
### Cross-process webhook conversation serialization — 2026-12-23

- The webhook conversation handler now requires a store-level `withConversationLock` operation and holds it across provider-history reads and message persistence. The PostgreSQL implementation checks out one pool client and uses a session-scoped advisory lock keyed by account plus HMAC conversation reference; the same checked-out session is used to unlock in `finally`.
- This extends serialization across separate handler instances and worker processes sharing the same PostgreSQL database. The in-memory per-handler queue remains a cheap local optimization; PostgreSQL is the cross-process authority.
- If lock acquisition or release has an uncertain connection outcome, the checked-out client is destroyed rather than returned to the pool with a potentially-held session lock. A handler failure still releases the lock and lets the durable inbox worker retry the event.
- This is a per-conversation lock, not a global account lock: unrelated conversations can proceed concurrently. The lock is held during the read-only Avito history request, so provider latency consumes one DB pool connection; configure pool capacity and worker concurrency accordingly.
- Offline tests cover lock lifecycle, exception cleanup, invalid keys, and serialization across two handler instances sharing the same store. No live Avito or production database calls were made.
### Webhook inbox lease fencing — 2026-12-23

- Every successful claim increments the durable `attempts` counter. That value is the fencing generation for the specific processing lease; owner ID alone is insufficient because a long-lived worker process can reclaim the same event using the same owner ID.
- Heartbeat renewal, completion, and retry transitions now require both the lease owner and exact claim attempt. PostgreSQL updates also require the row to remain PROCESSING and the lease to remain unexpired at the operation timestamp. A stale worker therefore cannot extend, complete, or reschedule an event after another claim has advanced the generation.
- Conversation refresh remains serialized by the PostgreSQL per-conversation advisory lock. If an old handler is still running when the inbox lease expires, a new handler for that conversation waits for the same lock; the old handler's final inbox transition is fenced, then the new handler refreshes the authoritative provider history and owns the current attempt.
- The attempt counter is monotonic across retries and reclamations; no schema migration is required. Offline tests cover stale renew/complete/retry rejection. No live Avito or production account calls were made.
### Crash recovery after conversation persistence — 2026-12-23

- Added an offline crash-window scenario: attempt 1 acquires the inbox event and persists the provider message, then stops before acknowledging the inbox row. After the lease expires, a second owner reclaims the event with the next attempt generation and refreshes the same conversation.
- Stable conversation/message HMAC identities let incremental history sync detect the persisted message as its overlap and stop before attempting another insert. The new owner then completes only its own attempt; the durable inbox reaches PROCESSED with one stored message.
- The test uses synthetic provider history and an in-memory store implementing lease expiry/reclaim; PostgreSQL retry SQL also has a focused contract test for the attempt fence and lease-expiry parameter positions.
- Review found and fixed a real gap: the PostgreSQL retry transition had accepted the attempt in its method input but did not include it in the SQL predicate. It now requires `attempts=$3` and an unexpired lease at `$4`, matching renew and complete.
- This validates recovery from the persistence-before-acknowledgement crash window and idempotent replay. It does not simulate an actual OS process kill or restart a production database; no live Avito, OpenAI, or production calls were made.
### Runtime key continuity and abandoned sync-run recovery — 2026-12-23

- Server webhook startup now uses the same fail-closed `loadAvitoConversationCryptoConfig` as the conversation ingestion layer. It accepts the established `AVITO_CONVERSATION_ENCRYPTION_KEY_BASE64` runtime variable and the concise `AVITO_CONVERSATION_ENCRYPTION_KEY` alias; the initial version label defaults to `v1` as documented. HMAC and AES keys must remain distinct and the AES key must decode to exactly 32 bytes.
- Added a restart-continuity test that encrypts a synthetic message with one loaded runtime configuration, loads a fresh configuration from the same environment values, and decrypts the stored envelope. The message reader now checks the persisted key version before attempting decryption, so an accidental version change fails with an explicit error instead of an opaque AES authentication failure.
- When a new worker successfully reclaims an expired account sync lease, the same PostgreSQL statement marks older `RUNNING` sync-run records for that account as `FAILED` with `WORKER_RESTART_RECOVERY`. A busy lease cannot trigger this cleanup. The migration-chain integration test now simulates an abandoned run, lets its lease expire, claims it from a new owner and verifies the old row is finalized in PostgreSQL.
- Key rotation is not yet implemented as a multi-key keyring: changing the encryption key requires a controlled re-encryption/backfill or a version-aware keyring before old messages can be read. Keep the existing key and version stable across restarts.