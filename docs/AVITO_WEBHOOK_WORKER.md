# Avito webhook background worker

## Runtime split

Run two independent services from the same repository and release:

1. **Content Studio web service** runs `scripts/content-studio-server.ts`. It validates the webhook route, encrypts and deduplicates incoming deliveries, writes them to PostgreSQL, and acknowledges only after durable inbox acceptance.
2. **Background worker** runs `npm run avito:webhook-worker`. It claims durable inbox rows, reads the corresponding conversation history through the pinned `avito-mcp@2.1.1` sidecar in read-only mode, persists encrypted messages, then completes/retries/dead-letters the inbox event.

Do not run the worker inside the web server process. Both services must use the same PostgreSQL database and the same conversation HMAC/encryption key material. The worker does not run migrations; deploy the schema migrations before starting it.

## Worker start command

```sh
npm run avito:webhook-worker
```

The command is deliberately fail-closed. It exits unless `AVITO_CONVERSATION_WORKER_ENABLED=true` is set on the dedicated background worker service.

## Required worker environment

| Variable | Purpose |
| --- | --- |
| `AVITO_CONVERSATION_WORKER_ENABLED` | Must be exactly `true` on the worker service only. |
| `DATABASE_URL` | Same PostgreSQL database as the web service. |
| `AVITO_USER_ID` | Positive Avito account/user ID; must match webhook `payload.value.user_id`. |
| `AVITO_CLIENT_ID` | Avito OAuth client ID for read-only Messenger history. |
| `AVITO_CLIENT_SECRET` | Avito OAuth client secret. |
| `AVITO_CONVERSATION_HMAC_KEY` | Stable private HMAC key, at least 32 UTF-8 bytes. |
| `AVITO_CONVERSATION_ENCRYPTION_KEY_BASE64` | Stable canonical Base64 encoding of exactly 32 random bytes. |
| `AVITO_CONVERSATION_ENCRYPTION_KEY_VERSION` | Active key version used for new writes; defaults to `v1`. |
| `AVITO_CONVERSATION_ENCRYPTION_PREVIOUS_KEYS` | Optional JSON object mapping retained old key versions to canonical Base64 32-byte keys; used only to decrypt older rows during a controlled rotation. Never remove an old key while rows still use its version. |

`AVITO_MCP_PROFILE_ID` is optional and defaults to `AVITO_USER_ID`. Set it separately only when the MCP profile identifier for the configured credentials differs from the Avito user ID. The worker maps these values to the upstream sidecar's `Profile_id`, `Client_id`, and `Client_secret` environment contract.

## Optional throughput controls

| Variable | Default | Bounds |
| --- | ---: | ---: |
| `AVITO_WEBHOOK_WORKER_BATCH_SIZE` | 10 | 1–100 |
| `AVITO_WEBHOOK_WORKER_CONCURRENCY` | 3 | 1–20 |
| `AVITO_WEBHOOK_POLL_INTERVAL_MS` | 5000 | 250–300000 |

The effective claim batch is `min(AVITO_WEBHOOK_WORKER_BATCH_SIZE, AVITO_WEBHOOK_WORKER_CONCURRENCY)`: the worker claims no more events than it can process concurrently, so leases are not held while waiting in an in-process queue. Conversation refresh uses a PostgreSQL advisory lock per account/conversation. Keep concurrency modest: each active conversation refresh holds one checked-out database connection while reading the provider history. The pool is sized to at least concurrency + one connection.

## Web service environment

The web service also needs `DATABASE_URL`, `AVITO_CONVERSATION_HMAC_KEY`, `AVITO_CONVERSATION_ENCRYPTION_KEY_BASE64`, and the same key version. It separately requires `AVITO_WEBHOOK_SECRET` and may set `AVITO_WEBHOOK_PATH` (default `/avito/webhook`) to expose the guarded ingress route.

`AVITO_WEBHOOK_SECRET` is an application-owned route guard; it is not an Avito-defined cryptographic sender signature. Do not describe it as provider-authenticated webhook signing. It must contain at least 32 UTF-8 bytes; use a cryptographically random value (for example, 32 random bytes encoded as hex), keep it private, and expose the endpoint only over HTTPS. Because it is carried in the callback URL path, configure proxy/access logs to redact that path segment.

## Provider callback contract and delivery recovery

The publicly available Messenger webhook specification documents a successful `200 OK` callback response within a 2-second timeout for endpoint verification. It does **not** specify delivery retry behavior, retry count, backoff, or a guaranteed response-code policy for failed deliveries. Do not rely on a `503` response to cause redelivery; it prevents the application from falsely acknowledging a failed durable write, while periodic read-only conversation reconciliation is the recovery fallback.

The ingress currently returns a uniform `200` for an invalid path secret, malformed JSON, oversized body, or body-read timeout, and does not persist those requests. This avoids distinguishing the configured route secret at the HTTP response layer, but means a wrong callback URL/secret or invalid delivery can be silently acknowledged. Keep the configured URL exact, redact its secret segment from logs, monitor the ingress/worker, and keep periodic history reconciliation enabled when operating the integration.

## Lifecycle and failure behavior

- Startup checks that the required PostgreSQL tables exist, then performs local MCP stdio `initialize` and `tools/list` negotiation only. It does not apply migrations or call an Avito account endpoint.
- After startup, the scheduler polls PostgreSQL. It calls only the read-only Messenger history operation when a queued event is claimed.
- PostgreSQL inbox claims are filtered by `AVITO_USER_ID`; the handler independently verifies the same account ID before fetching history. A shared database can therefore host separate account workers without one account's process consuming another account's events.
- The sidecar allowlist is enforced inside the application gateway and upstream MCP server. The worker has no message-send, mark-read, webhook-subscription, listing-mutation, or promotion tool.
- SIGTERM/SIGINT stops new scheduler batches, waits for the current batch, closes the MCP sidecar, and closes the database pool.
- If the MCP child process exits unexpectedly, the worker shuts down with a non-zero exit code so the hosting platform can restart the process. The liveness monitor supervises the child independently of batch errors. Durable inbox leases and attempt fencing allow another process to reclaim unfinished events.
- Logs contain batch counters and bounded error codes only. Do not add buyer names, chat IDs, message text, webhook payloads, or credentials to logs.
- CRM identity remains unresolved. This worker does not create CRM contacts, infer person identity, or write CRM pipeline events.

## Operator read API

The Content Studio web process exposes two authenticated, read-only endpoints over the persisted conversation store:

- `GET /api/avito/conversations?limit=50&offset=0` — account-scoped conversation summaries.
- `GET /api/avito/conversations/:conversationId/messages?limit=50&offset=0` — one conversation's bounded message page, decrypted inside the application boundary.

Both endpoints require `DATABASE_URL` and a positive `AVITO_USER_ID`. Message reads additionally require the same conversation encryption configuration as the worker, including `AVITO_CONVERSATION_ENCRYPTION_PREVIOUS_KEYS` when older rows still use historical key versions. The web server's existing Content Studio Basic Auth gate protects these routes; production/public deployments already fail startup without a sufficiently long `CONTENT_STUDIO_ACCESS_PASSWORD`.

The message route resolves the conversation with both the configured account ID and internal conversation ID before reading message rows. A conversation belonging to another account is returned as not found. Responses omit provider chat IDs, provider message IDs, participant identities, and raw reference hashes. They include only the internal conversation ID, listing association, timestamps, completeness flag, message direction/type/time, safe metadata, and decrypted message content. Pagination is limited to 100 records per request. Reads do not mark chats as read and do not call Avito.

A minimal read-only operator page is available at `/conversations` in the same authenticated Content Studio web process. It lists stored dialogs, opens their persisted message history, and indicates whether history is known to be complete. It uses text-only DOM rendering for message content; there are no send, mark-read, delete, CRM-match or promotion controls. This is a first usable read-only surface, not a full Messenger replacement.

These are API endpoints and a minimal read-only operator page, not yet a full Messenger replacement. They provide the account-scoped read contract needed by a later UI and CRM bridge without coupling either to the unfinished CRM schema.

## Deployment checklist

1. Apply migrations through the normal application migration step before starting either service.
2. Configure the web service with the webhook route secret and shared conversation keys.
3. Configure a separate background worker service with the required worker variables and start command above.
4. Copy the exact same HMAC key, active encryption key, historical keyring and key versions to both services. Do not regenerate them independently. For rotation, deploy the new active key version while retaining old versions in `AVITO_CONVERSATION_ENCRYPTION_PREVIOUS_KEYS`; only retire an old key after a verified re-encryption/backfill and a database audit shows no remaining rows use that version. This release adds multi-version decryption support, not an automated re-encryption job.
5. Keep the worker disabled until Avito Messenger credentials and account access are intentionally approved. Enabling it allows read-only Messenger history calls for queued events.
6. Verify worker startup and bounded batch metrics in service logs. No webhook registration or outbound Avito operation is performed by this worker.

## Current validation boundary

The worker entrypoint and lifecycle are covered by typecheck, unit tests for scheduler/supervisor behavior, and the repository CI pipeline. The worker has not been started against a real Avito account, a production database, or a deployed Render service. No live API request is implied by these instructions.


**Key lifecycle constraint:** keep `AVITO_CONVERSATION_HMAC_KEY` stable for the lifetime of stored conversation identities. It determines conversation/message reference hashes and inbox deduplication identities; changing it without a designed dual-hash migration would split identities and break joins/deduplication. Encryption keys may rotate independently through the versioned keyring. Key versions are restricted to 1–64 letters, digits, dots, underscores or hyphens.


## Read-only encryption-key usage inventory

Run the repository audit with `npm run avito:encryption-key-audit` against the target database before considering historical-key retirement. The command opens a PostgreSQL read-only transaction and reports aggregate counts only. It never selects ciphertext, provider IDs, account IDs, message content or webhook payloads.

The inventory covers **all four persisted encryption-envelope classes**:

| Stored data | Table | Version column |
| --- | --- | --- |
| Provider chat ID | `avito_conversations` | `provider_chat_id_key_version` |
| Provider message ID | `avito_conversation_messages` | `provider_message_id_key_version` |
| Message body | `avito_conversation_messages` | `encryption_key_version` |
| Webhook inbox payload | `avito_webhook_inbox` | `encryption_key_version` |

The report also emits a `<missing>` bucket for NULL or empty version values. Treat any row for a version in any envelope class as evidence that the version is still in use. A zero count for message bodies alone is not sufficient: chat IDs, message IDs and webhook inbox payloads have independently versioned envelopes.

This is an inventory aid only. It does not decrypt or re-encrypt data, verify ciphertext integrity, delete records, or authorize key retirement. Do not remove a historical key until a separately reviewed backfill covers all four envelope classes, the inventory has no remaining rows for that version (including no `<missing>` entries requiring investigation), and restore/recovery procedures have been verified.


## Read-only encryption key usage inventory

Before planning historical-key retirement, run the aggregate inventory against the intended database:

```sh
npm run avito:encryption-key-audit
```

The command requires `DATABASE_URL`, opens a PostgreSQL `READ ONLY` transaction and reports row counts grouped by key version for conversation ID envelopes, message ID envelopes, encrypted message bodies and webhook inbox payloads. It does not select ciphertext, provider identifiers, account IDs, message content or key material; it does not decrypt, re-encrypt, delete or mutate records.

A `<missing>` key-version group indicates legacy/incomplete envelope metadata and must be investigated before any key retirement. A zero count for an old version is only one prerequisite: verify schema coverage, backups and successful reads with the active keyring as part of a separately reviewed rotation procedure. The report never authorizes retirement by itself. Keep the HMAC key stable.


## Optional conversation history reconciliation worker

A separate, optional read-only worker can periodically reconcile conversations that were created from webhook events or whose provider history was previously truncated:

```sh
npm run avito:conversation-sync-worker
```

It is disabled unless `AVITO_CONVERSATION_SYNC_WORKER_ENABLED=true`. Configure it with the same `DATABASE_URL`, `AVITO_USER_ID`, Avito credentials, and exact same HMAC/encryption key material as the webhook worker. It requires the conversation and sync-state migrations to be applied before startup. It does not run migrations.

The worker performs an account-wide read-only conversation sync immediately at startup and then repeats at `AVITO_CONVERSATION_SYNC_INTERVAL_MS` (default 24 hours; accepted range 60 seconds–7 days). Webhooks remain the primary near-real-time path; the periodic sync is a recovery/backfill safety net. Incomplete conversations are scanned past known message overlap and become complete only when the provider returns a short final page. If the final supported offset is still full, the conversation remains incomplete and the sync reports `MESSAGE_HISTORY_LIMIT_REACHED`.

The worker uses a PostgreSQL account-level lease so only one sync process owns an account at a time. `AVITO_CONVERSATION_SYNC_LEASE_MS` defaults to 120 seconds and is renewed during pagination. Logs contain aggregate counts and bounded status/error codes only. No chat IDs, message content, buyer identities or credentials are logged.

This worker is not enabled or deployed by this PR. Starting it with the enable flag causes read-only Avito Messenger list/history calls; no message-send, mark-read, webhook-subscription, listing-write, Autoload upload, CRM or paid operation is exposed.
