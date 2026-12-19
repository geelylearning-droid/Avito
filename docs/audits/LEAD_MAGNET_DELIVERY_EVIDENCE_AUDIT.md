# Lead-Magnet Delivery Evidence Audit

**Date:** 2026-12-19  
**Scope:** repository-level architecture audit; no live Avito account, CRM, messaging API or production database access.

## Decision

Do not treat an approved asset, an accepted CTA, a generated first reply, a CRM CONTACT event, or an operator's intention to send as proof that the buyer actually received the promised material.

The Avito Messenger API exposes outbound text/image sending and message history. The send response identifies the created outbound message, but does not itself prove delivery. The generated SDK models derived from Avito's OpenAPI schema also expose a `read` Unix timestamp on message records ("time the interlocutor read the message"). This is a stronger, message-specific signal when present, but it is a read receipt—not a separate delivered receipt. Account-level behavior and webhook payloads still require verification against an authorized test account. Do not add a parallel generic event store or overload the sales-funnel event model.

## Avito Messenger API findings

The public Avito Messenger API surface and generated client models derived from the Avito OpenAPI schema indicate:

- Text send: `POST /messenger/v1/accounts/{user_id}/chats/{chat_id}/messages`; successful response contains an Avito message ID, creation time, outbound direction, type and content. This means **AVITO_ACCEPTED**, not delivered.
- Message history: `GET /messenger/v3/accounts/{user_id}/chats/{chat_id}/messages/`. Message records expose `direction`, `id`, `is_read` and `read`; the schema describes `read` as the Unix timestamp when the interlocutor read the message.
- Image delivery uses a separate upload-image and send-image path. The current text-send schema caps text at 1,000 characters. Do not promise arbitrary PDF/video/file attachments through this API until the official account documentation confirms support.
- The published Messenger API reference says company chat methods require the company's main-account authorization; an employee token cannot access chats for company listings where that employee is merely assigned, and chat/message read/send/image operations return errors for those company listings. This is a hard account-identity prerequisite, not a cosmetic warning.
- The published subscription matrix explicitly names Goods and Work (Maximum) and Services (Extended/Maximum), but does **not** explicitly name Real Estate. We must not assume the Services tier applies to Avito Real Estate. Category-specific eligibility for new-build property listings remains unconfirmed and is a go/no-go check with Avito support/account owner before any OAuth or webhook work.
- The audited endpoint set includes chats `GET /messenger/v2/accounts/{user_id}/chats`, messages `GET /messenger/v3/accounts/{user_id}/chats/{chat_id}/messages/`, text send `POST /messenger/v1/accounts/{user_id}/chats/{chat_id}/messages` (up to 1,000 characters in the schema), and webhook subscription `POST /messenger/v3/webhook`. These paths are registered in the repository as non-executable capabilities until account-level acceptance.
- References: [Avito Messenger API documentation](https://developers.avito.ru/api-catalog/messenger/documentation) (official entry point; page not directly readable in this audit session), [published Messenger section and account hierarchy notes](https://github.com/MissiaL/avito-api/blob/main/references/sections/messenger.md), [generated messenger models](https://github.com/zlexdev/avitoapi/blob/main/avitoapi/models/messenger.py), and [endpoint schema index](https://github.com/ilyautov/marketplaces-mcp-ru/blob/main/avito_mcp/endpoints.yaml). The latter sources are third-party mirrors/generated artifacts, not proof of this user's entitlement, account behavior or current live webhook payload.

**Evidence semantics:** do not create a `DELIVERED` status from a successful HTTP response. Record `AVITO_ACCEPTED` with the exact returned message ID. Record `READ_CONFIRMED` only when the exact outbound message has an explicit Avito `read` timestamp. A missing read timestamp means `UNKNOWN / NOT READ CONFIRMED`, not failure and not delivery. A network timeout after a send request is also `UNKNOWN`; reconcile message history before any retry to avoid duplicate replies.

## Existing mechanisms inspected

| Existing mechanism | What it proves | Why it is not delivery proof |
|---|---|---|
| `ReadyLeadMagnet.operationalEvidence` and passport-bound checks | Asset identity, approved passport snapshot, rights/approval attestation, locator/hash metadata, owner, channel capability and SLA declaration | It proves readiness/permission metadata, not that a send happened or succeeded |
| `LeadEvent` / `lead_events` and `PostgresCrmIngestionStore` | Sales-funnel stages: CONTACT, QUALIFIED, VIEWING, RESERVATION, DEAL, LOST; stable CRM source IDs and originating-contact links | It has no lead-magnet artifact/version, conversation reference, outbound channel, send attempt, provider receipt or delivery outcome |
| CRM completeness watermarks | How far lead and financial imports claim to be complete | They do not authenticate a particular outbound message or file delivery |
| Copy Critic feedback ledger | Human decisions about editorial findings | It is not a messaging or fulfilment ledger |
| Experiment activation/snapshot/event history | Creative assignment, evaluation and contamination history | Internal assignment and experiment events are not platform proof that a buyer received a creative or asset |

The CRM model's `CONTACT` stage means a contact event was recorded by the CRM source; it must not be reinterpreted as delivery of a presentation, plan, video or calculation. Likewise, a successful HTTP response from a local Content Studio endpoint only proves that a draft workflow completed.

## Required delivery evidence contract

Before the system can label a lead magnet as actually delivered, a future implementation must capture, at minimum:

- exact immutable lead-magnet asset identity and passport version; artifact ID, SHA-256 and the asset actually sent;
- destination channel and a stable, privacy-safe conversation/recipient reference;
- send attempt ID, timestamp, actor/operator, and idempotency key;
- outcome separated into `SEND_ATTEMPTED`, `AVITO_ACCEPTED`, `READ_CONFIRMED`, `FAILED`, `UNKNOWN` and `OPERATOR_RECORDED`; do not use a generic `DELIVERED` state without a documented Avito receipt;
- evidence source and external receipt/reference when the platform exposes one;
- a link to the originating listing/content version and, where available, the buyer's codeword/request.

A manually recorded operator action must be labelled `OPERATOR_RECORDED`, not represented as platform-confirmed delivery. A provider/API acknowledgement must only be treated as delivery confirmation when its documented semantics establish the relevant level (accepted, sent, delivered, or read); these states must not be conflated.

## Privacy and integrity constraints

- Prefer a pseudonymous conversation reference; derive it with HMAC-SHA-256 and a dedicated server-side key of at least 32 characters. Plain SHA-256 is insufficient for low-entropy or sequential chat IDs because they can be enumerated. Never store the HMAC key in event payloads or reuse the Avito OAuth client secret. Do not persist message bodies, phone numbers or unnecessary buyer personal data.
- Keep delivery records append-only. Corrections should be compensating records, not silent edits.
- Bind every record to the exact artifact and passport/content versions; never infer which asset was sent from the current asset name.
- Separate "ready to deliver", "send attempted", "provider accepted", "delivered" and "read" states.
- Do not use operator self-report or internal send intent as authoritative evidence for causal A/B claims.
- A delivery receipt must not grant listing publication approval or change property-fact provenance.

## Outbound-send approval boundary

The repository already has an `ActionPlan` / `Approval` contract and `evaluateExecutionGate`. It validates the plan payload hash, plan/approval identity, authorized approval actor, expiry, idempotency key and execution policy. The Messenger integration should reuse this boundary rather than creating a separate send-approval store. The repository operation registry now lists the Messenger chats, messages, text-send and webhook-subscribe operations as schema-audited but explicitly non-executable pending category and account acceptance.

For every API-backed outbound send, the plan must set `requiresApproval: true`, use a short expiry, include the exact artifact hash and passport/content versions plus the destination conversation reference in the approved payload, and require an authorized human actor. A changed artifact, message body or destination must produce a new payload hash and invalidate the old approval. The execution adapter must reconcile uncertain sends by message history before any retry. Approval confirms permission to attempt the send; it does not prove that the send was accepted, delivered or read.

## Implementation recommendation

1. Keep P1.49's passport-bound readiness gate as a prerequisite.
2. Before adding storage, confirm that the user's exact Avito Real Estate category and subscription are eligible; the published tier matrix does not name Real Estate. Confirm the company main-account credentials and operator workflow. Do not start OAuth or webhook work until both checks pass.
3. Reuse the existing `execution_audit_log` via the typed `lead-magnet-delivery-evidence` application contract; no new event table/store is introduced. Migration 0059 makes this audit table immutable at the database layer. Conversation references use keyed HMAC (not a reversible-by-enumeration plain hash); retry equality compares JSONB payloads canonically so key ordering cannot cause false idempotency conflicts.
4. Record API send responses as `AVITO_ACCEPTED`, and exact outbound-message `read` timestamps as `READ_CONFIRMED`. Keep manual fulfilment as `OPERATOR_RECORDED`; never conflate these states.
5. The persistence contract is implemented, but the Avito OAuth client, webhook endpoint/payload parser, account entitlement check and real chat send/read reconciliation are not. Implement them only after an authorized account owner provides a test account and approves the integration. No live messaging or account mutation in this phase.

## Current acceptance status

- Passport-bound asset readiness: implemented in PR #327; PR CI passed.
- Real asset delivery: **NOT IMPLEMENTED / NOT VERIFIED**.
- Avito API send acceptance and message-read evidence: **SCHEMA-INDICATED; ACCOUNT-LEVEL VERIFICATION PENDING**.
- Messenger operation registry: **SCHEMA-AUDITED, FAIL-CLOSED / NON-EXECUTABLE** until the exact Real Estate category entitlement and company main-account credentials are verified.
- Typed delivery evidence persistence through existing `execution_audit_log`: **IMPLEMENTED IN THIS CHANGE; NOT CONNECTED TO LIVE AVITO**.
- Arbitrary file/PDF delivery through Messenger API: **NOT ESTABLISHED**; text and image are the currently supported implementation paths evidenced by the schema.
- Browser/operator acceptance with real, rights-cleared materials: still pending.
