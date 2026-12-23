# Avito conversations — retention and deletion policy (decision draft)

**Status:** design draft; no retention periods approved; no deletion implementation enabled.

## 1. Purpose and safety boundary

This policy defines how the application may eventually retain and delete Avito conversation data. It is not legal advice and does not determine the agency's statutory, contractual or platform obligations. The owner must approve the business periods and obtain any required legal/privacy review before enforcement is implemented.

Until approval:
- retain existing records under the current operational behavior;
- do not run cleanup jobs, TTLs, partition drops, bulk deletes or key destruction;
- do not infer a retention period from message age, processing status, database defaults or encryption-key rotation;
- do not treat webhook `PROCESSED` or `DEAD_LETTER` as automatic deletion permission.

## 2. Data classes and independent lifecycle

| Data class | Current storage | Lifecycle concern |
| --- | --- | --- |
| Conversation metadata and encrypted provider chat ID | `avito_conversations` | Needed to list and reconnect the conversation; contains independently encrypted identifier |
| Messages, encrypted provider message ID and encrypted body | `avito_conversation_messages` | Buyer correspondence and evidence; identifier and body have separate key versions |
| Webhook inbox event and encrypted payload | `avito_webhook_inbox` | Retry, deduplication, crash recovery and investigation; includes pending and dead-letter work |
| Sync-run and operational state | `avito_conversation_sync_runs` and related lease state | Operational diagnostics; must not be confused with message content retention |
| Audit events | Existing audit store | Separate retention and integrity policy; conversation deletion must not silently rewrite audit history |

The four encrypted envelope classes are independent: conversation chat ID, message ID, message body and webhook inbox payload. Deleting or re-encrypting one class does not retire a key used by another.

## 3. Owner decisions required before enforcement

No numeric defaults are proposed here. The owner must approve each period and its start event.

| Decision | Required owner choice |
| --- | --- |
| Message history | How long to retain message bodies after the last relevant conversation activity, and whether inbound/outbound messages differ |
| Conversation metadata | Whether metadata remains after message-body deletion, and for how long |
| Webhook inbox — processed | How long processed events remain available for deduplication and operational investigation |
| Webhook inbox — retry/pending | Must remain until successfully processed or explicitly resolved; define maximum operational age and escalation |
| Webhook inbox — dead letter | How long failed events remain available for repair/investigation; deletion requires explicit resolution |
| Sync runs and diagnostics | Retention period for aggregate operational records, excluding payloads and personal data |
| Legal/privacy hold | Who can place/release a hold, what scope it covers, and how release is audited |
| Backup copies | Backup expiry and restore behavior, including how a deletion request is re-applied after restore |
| Deletion requests | Who can authorize, verify and record a request, and the expected completion/exception workflow |

The clock-start event must be explicit for every approved period (for example, last message activity, processing completion, or manual resolution). Do not use database row `created_at` as a substitute unless the owner explicitly approves it.

## 4. Non-negotiable deletion safeguards

When a policy is approved and implementation is separately reviewed, cleanup must:

1. Start in **dry-run only** and report aggregate candidate counts by data class and reason; never print message bodies, raw provider IDs, ciphertext or account identifiers.
2. Exclude records under legal/privacy hold, active sync, active webhook lease, pending/retry processing, and unresolved dead-letter investigation.
3. Preserve referential integrity and use bounded, resumable batches with deterministic selection and idempotent retries.
4. Record an immutable, privacy-minimized audit event for the authorization, policy version, scope, counts and outcome; never copy deleted message content into the audit record.
5. Require an explicit authorized approval to execute deletion. A dry-run, scheduler tick, age threshold or model decision is not approval.
6. Verify post-delete counts and ensure deleted data is not reintroduced as active data by backup restore or replay.
7. Keep encryption keys until all ciphertext using each key version is gone from every envelope class and backup/restore obligations are satisfied. Key destruction is a separate, irreversible approval.

## 5. Webhook-specific constraints

- Pending and retry events are operational work, not expired history.
- Processing events with a live lease must not be deleted.
- Dead-letter events require an explicit resolution decision before deletion.
- Processed-event retention must remain compatible with the configured provider retry/replay and local deduplication horizon. Those horizons must be established from verified provider behavior and operational requirements before choosing a period.
- A webhook payload may contain identifiers and message data; it must follow an approved data classification even when its status is terminal.

## 6. Restore and deletion consistency

A database restore can reintroduce records deleted after the backup snapshot. A ledger stored only in the same database or backup/restore failure domain is insufficient because it can be rolled back together with the deleted records. The required independent-ledger architecture, event ordering, restore quarantine and failure tests are specified in [Avito deletion ledger and backup-restore reconciliation](AVITO_DELETION_LEDGER_RESTORE_DESIGN.md). No ledger store or reconciliation mechanism is implemented.

## 7. Implementation gates

No enforcement code should be enabled until all of the following are true:

- owner-approved periods and start events exist for every data class;
- legal/privacy review confirms the intended treatment of holds, access/deletion requests and backups;
- webhook retry/replay and dead-letter operational horizons are documented;
- dry-run candidate selection is tested against active leases, holds, partial history and cross-account isolation;
- deletion ledger/restore reconciliation is designed and tested;
- operator approval, audit trail, rollback/recovery and post-delete verification are tested;
- separate owner approval is given to enable actual deletion.

## 8. Current implementation status

This document is a decision draft only. There is no retention scheduler, TTL, purge endpoint, deletion worker, deletion ledger, legal-hold store, automated re-encryption/backfill or key-destruction path. Existing read-only encryption-key usage inventory is not a deletion tool and does not authorize key retirement.


## 9. Read-only age review (implemented; not a purge preview)

A bounded read-only age inventory is available as `npm run avito:retention-review`. It requires `DATABASE_URL` and an explicit `AVITO_RETENTION_REVIEW_CUTOFFS` JSON object with four UTC timestamps. The report separates message bodies from message identifiers, and conversation metadata from encrypted conversation identifiers; these are separate data/envelope classes even though they currently share row-level timestamps:

```json
{
  "messagesBefore": "2026-01-01T00:00:00.000Z",
  "conversationsBefore": "2026-01-01T00:00:00.000Z",
  "processedWebhookBefore": "2026-01-01T00:00:00.000Z",
  "syncRunsBefore": "2026-01-01T00:00:00.000Z"
}
```

The example dates illustrate the input format only; they are not recommended or approved retention periods. The command runs inside a PostgreSQL `READ ONLY` transaction and reports aggregate counts by data class/status. Message-body counts include only rows with a stored encrypted body; message-identifier counts include all message rows. Conversation metadata and chat-identifier counts currently use the same last-message timestamp as an age proxy, not a separately approved lifecycle event. Processed webhook payloads are counted separately from pending, retry, processing and dead-letter operational rows; running sync rows are also reported. It never outputs record IDs, account IDs, ciphertext or message content.

**Important:** rows older than a supplied cutoff are age matches only, not deletion candidates. The current schema has no legal/privacy-hold registry and the report cannot assess backup retention, restore reconciliation, provider replay horizons or case-specific exceptions. The output explicitly states `deletionAllowed: false`. No deletion, mutation, decryption or scheduling is performed.
