# Avito deletion ledger and backup-restore reconciliation

**Status:** architecture decision draft. No ledger store, deletion executor, restore gate or external storage provider is implemented or configured.

## Decision

The deletion ledger must live outside the PostgreSQL database and outside the backup/restore failure domain of the Avito conversation store.

A ledger table in the same database is insufficient: restoring an older database snapshot can roll back both the deleted records and the tombstones that would suppress their resurrection. A ledger stored in the same backup set or restored from the same point-in-time snapshot has the same defect.

The production design must select an independently durable control plane (for example, a separately administered append-only store with immutable retention/versioning). This document does not select a vendor or imply that such a store is available.

## Ledger event contract

Each append-only event should contain only the minimum reconciliation metadata:

- globally unique event ID and strictly increasing ledger sequence;
- event kind: DELETE_AUTHORIZED, DELETE_APPLIED, DELETE_VERIFIED, HOLD_PLACED, HOLD_RELEASED, or RESTORE_RECONCILED;
- opaque account scope, data class and stable HMAC reference to the subject;
- approved policy version, opaque approver principal and authorization timestamp;
- operation timestamp, bounded reason code and result code;
- previous-event digest and current authenticated digest/signature.

Do not store buyer names, message bodies, phone numbers, raw Avito chat/message IDs, webhook payloads, ciphertext, or free-form notes. The ledger reference must be generated from the same stable identity namespace as the protected record, using a dedicated HMAC key; it must not be a reversible provider ID or an unkeyed hash of a low-entropy identifier.

Data classes must distinguish at least message body, message identifier, conversation metadata, conversation identifier and webhook payload. A body-only deletion must not silently tombstone the message identifier or conversation. Cascading deletion must be represented explicitly as separate scoped events or a reviewed parent operation with deterministic child references.

## Ordering and failure semantics

1. Validate owner-approved policy, legal/privacy holds, account scope and current record state.
2. Append and durably confirm DELETE_AUTHORIZED before any destructive database operation. The authorization event is a conservative tombstone intent for restore reconciliation.
3. Execute a future separately approved, bounded and idempotent deletion operation.
4. Append DELETE_APPLIED, then independently verify the expected post-delete state and append DELETE_VERIFIED.
5. If the process crashes after authorization but before deletion, reconciliation may find the record still present. It must keep the record quarantined from normal application access and route it to a reviewed resume/resolve workflow; it must not silently discard the authorization event.
6. If deletion succeeds but the result event is missing, restore reconciliation must treat the authorization as effective and safely re-apply/verify the deletion.
7. Ledger append failure means no destructive operation may start. A database deletion succeeding without a durable ledger event is an unacceptable split-brain outcome and must trigger incident handling.

A later explicit, authorized hold-release or correction event must not erase history. Event history is append-only; corrections supersede earlier state by sequence and reference.

## Integrity and availability

- Use conditional append with a single monotonic sequence allocator or an equivalent concurrency-safe mechanism.
- Authenticate each event and chain it to the previous digest; periodically anchor signed checkpoints in an independently controlled location.
- Protect signing/HMAC keys separately from the conversation encryption keyring and database credentials. Rotation needs a versioned verification path and must not invalidate historical ledger verification.
- Enforce immutable retention/object lock or equivalent append-only guarantees with narrowly scoped writer and read-only recovery roles.
- Monitor ledger replication lag, append failures, sequence gaps, digest/signature failures and checkpoint age.
- Back up/export the ledger independently and test recovery of both ledger data and verification keys. Independence must be demonstrated, not assumed from a separate table or bucket name.

## Restore gate and reconciliation algorithm

A restored conversation database must remain quarantined: do not expose its read API, start webhook consumers, accept replayed events into normal processing, or run sync workers until reconciliation passes.

1. Restore the database and record the backup snapshot/checkpoint identity.
2. Fetch and cryptographically verify the latest independent ledger checkpoint and all subsequent events. Reject sequence gaps, invalid digests, unknown key versions or an unavailable ledger.
3. Compare the database's recorded ledger watermark with the independent ledger's verified high-water mark. A lower database watermark is expected after an older restore; a higher or inconsistent watermark is an integrity incident.
4. Build the effective state by account scope, data class and subject reference. Include durable DELETE_AUTHORIZED intents unless a later valid resolution explicitly supersedes them. Apply holds and releases according to event order and authorization rules.
5. Find restored rows matching effective deletion tombstones. Produce an aggregate-only reconciliation plan first. No raw identifiers or message content in logs/reports.
6. Execute only through a separately approved, bounded, idempotent recovery operation; verify that no matching active rows remain. If the implementation is not yet available, remain quarantined and require manual recovery rather than opening traffic.
7. Append a RESTORE_RECONCILED event with snapshot identity, verified ledger watermark, policy version, aggregate counts and outcome. Do not include raw IDs or payloads.
8. Release quarantine only after all checks pass and a durable reconciliation checkpoint is confirmed.

Provider webhook replay and incremental Avito sync must not re-create tombstoned data. Ingestion needs an account/data-class/reference tombstone check before persistence; rejected replay attempts should be counted without logging their payload. This enforcement is not implemented.

## Required failure tests before production

- Restore a snapshot taken before a later deletion authorization; prove the old row is found and remains quarantined.
- Crash after authorization but before delete; prove recovery does not lose the intent.
- Crash after delete but before DELETE_APPLIED; prove replay is idempotent.
- Restore while ledger is unavailable, stale, truncated or has a sequence gap; prove the app remains quarantined.
- Tamper with an event, chain digest, signature or key version; prove verification fails closed.
- Replay a webhook or run a history sync for a tombstoned subject; prove no resurrection.
- Verify body-only deletion leaves the message identifier untouched unless separately authorized.
- Verify account isolation, hold precedence, concurrent append ordering and partial-batch recovery.
- Verify the ledger and verification keys can be recovered independently of the conversation database backup.

## Explicit non-goals at this stage

No migration, ledger database/table, external provider, HMAC/signing key, deletion endpoint, deletion worker, automatic restore gate, tombstone enforcement, retention period or destructive operation is added by this design. It is an architecture contract for a later separately approved implementation.
