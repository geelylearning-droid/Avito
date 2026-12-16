# Secure Employee Fact Review Workflow

Status: implementation contract for the next PKP slice  
Parent: `feat/property-knowledge-profile-p0` at `984cfefa70427e2aaf60e565f165d0efb0a8c5d7`

## Why this slice exists

Passport review confirms that extraction matches the uploaded document. It does not confirm that each imported fact is eligible for listing copy. PKP facts therefore remain `pending_review` until a separate employee decision is recorded.

The persistence operation `PostgresPropertyKnowledgeStore.reviewFact` already supports confirm/reject decisions and an append-only audit record. It must not be exposed through an endpoint that accepts `reviewerId` from an unauthenticated request body.

## P0 scope

Build an employee workflow that lets an authorized reviewer:

1. Select a property and inspect its PKP facts.
2. Open one fact and inspect its value, scope, field key, evidence, source, observation time, freshness, current status, conflicts and review history.
3. Confirm or reject the fact with a required reason.
4. See a clear result when confirmation is blocked by competing values or missing evidence.
5. Review the remaining conflicting facts explicitly; do not silently select a winner.
6. See which facts are eligible for listing claims after review.

The review action is an audit event. It does not edit the source passport, change Avito, publish an ad, or automatically generate a draft.

## Identity and trust boundary

### Required rule

Reviewer identity must come from a server-verified authentication context. Never trust a `reviewerId`, role, property permission, or source-approval decision supplied in JSON by the browser.

### Initial adapter contract

Keep the application independent of a particular identity provider. Define a server-side `AuthenticatedReviewer` contract with:

- immutable reviewer subject ID;
- verified roles/scopes;
- property authorization scope;
- authentication method and issuer metadata for audit/debugging.

The P0 adapter uses a signed assertion from a trusted reverse proxy. It uses these headers: `x-cs-reviewer`, `x-cs-roles`, `x-cs-properties`, `x-cs-timestamp`, `x-cs-body-sha256`, `x-cs-nonce`, and `x-cs-signature`. The HMAC-SHA256 payload binds the HTTP method, exact request target (including query string), reviewer subject, sorted roles, sorted property UUIDs, timestamp and actual request-body digest. The application reads and hashes the request body before executing a review action. Every assertion carries a UUID nonce; the application records it in `property_fact_review_nonces` and rejects reuse, including on read requests. Expired nonce rows can be pruned after their validity window. It uses `CONTENT_STUDIO_TRUSTED_REVIEWER_SECRET` as the shared secret.

The trusted proxy must satisfy all of the following:

- a dedicated shared secret is configured on the application server;
- the reverse proxy strips all client-supplied identity/signature headers before setting its own;
- the assertion signature is verified server-side with constant-time comparison;
- the assertion is bound to the HTTP method, normalized path, timestamp and request-body digest;
- timestamps outside a short configured clock-skew window are rejected;
- the application is reachable only from the trusted proxy on a private network;
- missing or invalid assertions fail closed with 401; missing server configuration returns 503.

Do not treat plain `X-Forwarded-User`, `Remote-User`, a browser-supplied user ID, or a request-body field as authentication. Do not add a development bypass that can be enabled in production accidentally. If a trusted proxy is not configured, review routes remain unavailable.

A later OIDC/JWT adapter can implement the same contract without changing the fact-review use cases.

## Authorization

- `pkp:read` is required to list or inspect facts and evidence.
- `pkp:review` is required to confirm or reject a fact.
- The reviewer must be authorized for the requested property; possession of a UUID is not authorization.
- Source access approval is a separate permission and is not included in this P0 review action.
- Do not expose evidence excerpts or source metadata to unauthenticated users.
- Do not claim that this slice secures every existing Content Studio route. Global API authentication remains a separate deployment requirement.

## HTTP contract

Implemented routes:

- `GET /api/pkp/facts?propertyId=<uuid>` — authenticated, property-scoped fact/evidence/review view.
- `POST /api/pkp/facts/:factId/review` — authenticated confirm/reject action.

Review request JSON contains only:
- `decision`: `confirm` or `reject`;
- `note`: required non-empty reason.

The server resolves the reviewer subject and permissions from the verified authentication context and passes that subject to the store. The endpoint rejects unexpected JSON keys, including a client-supplied reviewer identity; it is never used for audit. The UI sends only the decision and reason.

Responses must distinguish:
- unauthorized (401);
- authenticated but forbidden (403);
- invalid input (400);
- fact not found in the authorized property scope (404);
- business conflict / missing evidence (409);
- unexpected server failure (500).

Do not leak whether a fact exists outside the reviewer's authorized property scope.

## UI requirements

- Show pending, confirmed, rejected, conflict and stale states distinctly.
- Show fact value and scope so building-level facts cannot be mistaken for unit-level facts.
- Show evidence role, source, excerpt, observed timestamp, source approval and freshness result.
- Require a reason before confirm/reject.
- Confirmation is disabled when no supporting evidence exists.
- Conflict state must show all competing active values; the reviewer must resolve them explicitly.
- Display the immutable review history with reviewer, decision, reason and timestamp.
- Never auto-confirm facts based on parser confidence or passport extraction review.
- Do not put secret tokens or reviewer identity in local storage or client-controlled hidden fields.

## Required tests

### Authentication
- missing assertion -> 401;
- invalid signature -> 401;
- stale/future assertion timestamp -> 401;
- altered method/path/body -> 401;
- client-supplied reviewer ID cannot change the authenticated subject;
- no configured trust secret -> review routes fail closed.

### Authorization and isolation
- authenticated user without `pkp:read` cannot list facts;
- authenticated user without `pkp:review` cannot review;
- user without access to the property cannot read or review it;
- another property's fact ID cannot be used to cross property boundaries;
- source approval permission is not implied by fact-review permission.

### Review behavior
- confirm requires supporting evidence and a reason;
- reject requires a reason;
- conflicting active values remain blocked until explicitly resolved;
- audit reviewer ID comes only from the verified principal;
- every decision creates an append-only audit row;
- retries do not silently reverse rejected facts;
- `/api/draft` remains blocked until the fact verification gate passes.
- The API and UI never accept reviewer identity from the browser; the trusted proxy must add and sign the assertion headers.

### HTTP integration
Run against isolated PostgreSQL with migrations applied. Cover authenticated list, evidence visibility, confirm/reject, conflict, unauthorized access, property isolation and the unchanged draft gate.

## Out of scope

- Avito or CRM integration;
- automatic publication;
- automatic source discovery or scraping;
- source access approval UI;
- a full organization/team/role administration system;
- global authentication for every existing Content Studio route;
- bypassing CAPTCHA, authentication or source access restrictions.

## Definition of done

- No review endpoint accepts reviewer identity or permissions from the client.
- Every review route fails closed without verified server-side identity.
- Property-level authorization is enforced before data is returned or mutated.
- Evidence and conflict context are visible to the reviewer.
- Confirm/reject decisions remain transactional and append-only.
- Automated tests cover authentication, authorization, property isolation and review behavior.
- CI passes on the feature branch.
- The PR remains Draft until the workflow is reviewed; no PR is merged automatically.
