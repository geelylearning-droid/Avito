# Lead-Magnet Delivery Evidence Audit

**Date:** 2026-12-19  
**Scope:** repository-level architecture audit; no live Avito account, CRM, messaging API or production database access.

## Decision

Do not treat an approved asset, an accepted CTA, a generated first reply, a CRM CONTACT event, or an operator's intention to send as proof that the buyer actually received the promised material.

The repository currently has no established outbound-message delivery receipt contract that can prove delivery of a specific lead-magnet artifact to a specific Avito conversation. Do not add a parallel generic event store or overload the sales-funnel event model.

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
- outcome separated into `SENT_CONFIRMED`, `FAILED`, `UNKNOWN` and `OPERATOR_RECORDED`;
- evidence source and external receipt/reference when the platform exposes one;
- a link to the originating listing/content version and, where available, the buyer's codeword/request.

A manually recorded operator action must be labelled `OPERATOR_RECORDED`, not represented as platform-confirmed delivery. A provider/API acknowledgement must only be treated as delivery confirmation when its documented semantics establish the relevant level (accepted, sent, delivered, or read); these states must not be conflated.

## Privacy and integrity constraints

- Prefer a pseudonymous conversation reference; do not persist message bodies, phone numbers or unnecessary buyer personal data.
- Keep delivery records append-only. Corrections should be compensating records, not silent edits.
- Bind every record to the exact artifact and passport/content versions; never infer which asset was sent from the current asset name.
- Separate "ready to deliver", "send attempted", "provider accepted", "delivered" and "read" states.
- Do not use operator self-report or internal send intent as authoritative evidence for causal A/B claims.
- A delivery receipt must not grant listing publication approval or change property-fact provenance.

## Implementation recommendation

1. Keep P1.49's passport-bound readiness gate as a prerequisite.
2. Before adding storage, inspect the actual supported Avito messaging capability and the CRM/operator workflow that will own the send.
3. If an official delivery receipt is available, extend the narrowest existing owned event boundary with an append-only, asset-linked receipt; do not create a second generic event platform.
4. If no authoritative receipt is available, support a clearly labelled manual operator fulfilment record and keep it distinct from platform-confirmed delivery.
5. Only after a real operator workflow and source contract exist, add integration and focused tests. No fake delivery events, no live messaging or account mutation in synthetic tests.

## Current acceptance status

- Passport-bound asset readiness: implemented in PR #327; PR CI passed.
- Real asset delivery: **NOT IMPLEMENTED / NOT VERIFIED**.
- Platform-confirmed delivery receipts: **NO SUPPORTED CONTRACT ESTABLISHED BY THIS AUDIT**.
- Browser/operator acceptance with real, rights-cleared materials: still pending.
