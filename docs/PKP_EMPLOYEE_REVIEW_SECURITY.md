# PKP Employee Fact Review — Security and Implementation Contract

Status: implementation contract for the P0 employee-review workflow

Parent implementation: `feat/property-knowledge-profile-p0` at `984cfefa70427e2aaf60e565f165d0efb0a8c5d7`.

## Goal

Allow an authenticated employee to inspect the facts imported from a property's passport, inspect their evidence, and explicitly confirm or reject each fact. The review decision must be attributable to a server-authenticated employee and remain append-only in `property_fact_reviews`.

This workflow is separate from passport extraction review. Confirming that the parser extracted a passport field correctly does not confirm that the fact is suitable for use in listing copy.

## Non-negotiable security properties

1. Never accept `reviewerId`, role, or employee identity from request JSON, query parameters, or client-controlled headers.
2. Resolve the employee identity exclusively from a valid server-side session.
3. No public self-registration. Accounts are provisioned by an administrator through a controlled bootstrap/admin path.
4. Store only password hashes (scrypt or Argon2id with per-user salt and explicit parameters); never store or log plaintext passwords.
5. Session cookies are opaque, HttpOnly, SameSite=Lax or stricter, path-scoped, and Secure whenever HTTPS is used. Store only a cryptographic hash of the session token server-side.
6. Rotate the session identifier after successful login; expire sessions and support logout/revocation.
7. Protect every state-changing authenticated route against CSRF: validate Origin/Host relationship and require a session-bound CSRF token in a custom header. Do not rely on SameSite alone.
8. Apply rate limits and generic error messages to login; do not reveal whether a username exists.
9. Fail closed if auth configuration, session storage, employee status, role, or CSRF validation is missing or invalid.
10. A non-loopback bind must not start unless production-grade authentication is enabled and HTTPS is enforced at the application or a documented trusted reverse-proxy boundary. Never trust arbitrary forwarded headers.
11. Keep the existing default bind at `127.0.0.1`; localhost mode is not a substitute for auth on a shared/network deployment.
12. All PKP review queries and mutations must be property-scoped and parameterized. A reviewer may review only properties they are authorized to access.

## P0 authentication model

Use first-party PostgreSQL-backed employee accounts and opaque server-side sessions; do not add a third-party identity provider in this slice.

Proposed persistence:
- `content_studio_users`: immutable UUID, unique normalized login, display name, password hash, role (`admin`, `reviewer`, `reader`), active flag, timestamps.
- `content_studio_sessions`: user FK, SHA-256 token hash, CSRF token hash, created/last-seen/expiry/revoked timestamps; no raw bearer token persisted.
- Add indexes for active login lookup, token hash lookup and expiry cleanup. Do not put credentials in source control or migrations.

Password hashing must use Node's built-in `crypto.scrypt` with a random salt and versioned encoded format unless the implementation explicitly adopts a maintained Argon2id dependency. Compare derived hashes with `timingSafeEqual`. Enforce a documented minimum password length and bounded login/password input sizes.

Bootstrap must be explicit, one-time, and safe:
- Create the initial admin using a CLI command that reads the password from a TTY or stdin without echo, not command-line arguments or logs.
- Refuse to bootstrap if an active admin already exists.
- Do not provide a default password or seed credentials.
- No unauthenticated HTTP endpoint may create users or change roles/passwords.

## Authorization matrix

| Capability | admin | reviewer | reader |
|---|---:|---:|---:|
| View property facts and evidence | yes | yes | yes |
| Confirm/reject a fact | yes | yes | no |
| Review source access approval | yes | no | no |
| Provision/deactivate users | yes | no | no |
| View review audit history | yes | yes | yes |

Property access must be checked independently of role. Until property membership/assignment exists, the initial P0 may permit access only to properties explicitly granted to the user in a join table; do not assume that knowing a UUID grants access.

## HTTP contract

- `GET /api/auth/session`: return authenticated user summary and a CSRF token for the current session; never return token hashes or password metadata.
- `POST /api/auth/login`: validate credentials, rotate/create a session, set cookie, return CSRF token. Generic failure response.
- `POST /api/auth/logout`: require valid session and CSRF token, revoke session and clear cookie.
- `GET /api/pkp/properties/:propertyId/facts`: require session and property authorization; return atomic facts, status, scope, field key, and evidence metadata needed for review. Avoid exposing unnecessary raw personal data.
- `POST /api/pkp/facts/:factId/review`: require reviewer/admin role, session, CSRF, property authorization; body contains only `decision` and `note`. Derive `reviewerId` from the authenticated session on the server. Validate decision and non-empty bounded note. Use the existing transactional store operation.
- Source access approval remains admin-only and is not included in the fact-review endpoint.

Responses must distinguish unauthenticated (401), unauthorized (403), not found/out-of-scope (404 where appropriate to avoid enumeration), invalid input (400), and domain conflict (409). Do not return stack traces.



### Property-scoped legacy reads — first slice

Non-admin employees may now use only a narrow allowlist of read-only legacy endpoints when the target resolves to a property with an explicit grant:
- `GET /api/objects/:propertyId`, `/listings`, and `/versions` (the property ID is the route ID).
- `GET /api/photo-library?propertyId=…`.
- `GET /api/photo-file/:photoId` (property ID is resolved from `listing_media`).
- `GET /api/listings/:listingId/content-performance` and `GET /api/financial-center/trends/:listingId` (property ID is resolved from `listings`).

Unknown, unscoped, or ungranted resources return 404. Global financial, competitor, promotion, experiment and unscoped collection endpoints remain admin-only.

Explicit reviewer write exceptions are limited to property-scoped workflows:
- Passport upload/review and PKP fact review.
- Reviewed draft generation, version edit/selection and listing-version assignment.
- Photo assessment/upload, cover selection, deletion and reorder for the exact granted property.

Every reviewer write requires a valid session, CSRF and an explicit property grant. Photo writes additionally recheck the active employee, reviewer role, grant row and parent property under locks inside the final database transaction; model calls and file processing remain outside the transaction. Revocation therefore serializes against the database mutation. Other non-admin writes remain denied. Do not broaden this allowlist without route-specific property-resolution and final-transaction authorization tests.

### Legacy API protection — interim lockdown

The current branch now applies a central guard to every remaining `/api/*` route after the explicit auth and property-scoped PKP handlers:
- Missing/invalid session: `401`.
- Any authenticated non-admin role: `403` for legacy APIs outside the explicit property-scoped reviewer exceptions listed above. Reader accounts remain read-only.
- Admin read requests are permitted.
- Admin state-changing requests require same-origin validation and the session-bound CSRF cookie/header pair.
- The guard intentionally fails closed instead of trusting a property UUID or request body that legacy handlers were not designed to authorize.

This is a containment measure, not the final authorization design. It protects the existing API surface while route-by-route property ownership and role semantics are implemented. Keep the loopback-only startup restriction in place.

Integration coverage asserts anonymous legacy API rejection, reviewer denial for unscoped legacy reads/writes, CSRF enforcement, reviewer property-grant fencing for photo writes, and server-side authorization for PKP/content workflows. Photo mutations recheck the grant inside the write transaction rather than relying only on the route preflight.

## UI contract

- Add a dedicated PKP review section, separate from passport extraction review.
- Select an authorized property, then show facts grouped by scope and status.
- Each fact displays its value, source/evidence excerpt, observation date, freshness/expiry and any conflict or verification blockers.
- Confirm/reject requires a reason. No bulk confirm in P0.
- After each action, refresh from the server and show the persisted status and audit timestamp.
- The UI must not send reviewer identity. It sends only decision, note, and CSRF token header.
- Reader role sees the evidence and audit state but no active review controls.

## Required tests / acceptance criteria

### Authentication
- Unauthenticated API access is rejected.
- Wrong credentials return the same generic response for unknown users and wrong passwords.
- Session token is rotated on login; raw token is never persisted.
- Expired, revoked, inactive-user and tampered sessions are rejected.
- Logout revokes the session.
- Login rate limit is enforced.
- Password hash uses unique salt and constant-time comparison.

### CSRF and deployment
- Missing/invalid CSRF token blocks state-changing requests.
- Foreign Origin is rejected.
- Secure cookie attributes are correct under HTTPS.
- Non-loopback bind without secure auth/HTTPS configuration fails startup.
- Arbitrary `X-Forwarded-Proto` or identity headers cannot grant trust.

### Authorization and audit
- Client-supplied `reviewerId` is ignored/rejected; audit uses the session user UUID.
- Reader cannot confirm/reject.
- Reviewer cannot provision users or approve sources.
- User cannot access an unassigned property by guessing its UUID.
- Confirm/reject records append-only audit entries and preserves reason.
- Conflicts, missing evidence and rejected facts follow existing PKP domain rules.
- Cross-property fact IDs cannot be reviewed.
- No review endpoint is reachable without authentication.

### Integration
- End-to-end test: bootstrap test user, login, list property facts/evidence, confirm/reject with CSRF, inspect audit record, logout, verify access denied.
- Tests use isolated PostgreSQL databases/schemas and synthetic data only.
- Existing passport review remains an extraction-review step; facts stay `pending_review` until this separate workflow confirms them.

## Delivery sequence

1. Implement auth domain/persistence and migrations.
2. Implement login/session/CSRF middleware and secure startup guard.
3. Add property grants and role checks.
4. Add read-only facts/evidence endpoint.
5. Add authenticated confirm/reject endpoint, deriving reviewer identity server-side.
6. Add minimal UI and audit visibility.
7. Add unit, HTTP integration, negative-security, and migration-chain tests.
8. Update deployment docs; keep external network exposure disabled by default.

## Explicit non-goals

No Avito or CRM integration, no automatic publication, no third-party identity provider, no public registration, no password-reset email workflow, no bulk fact approval, and no change to PR #176 or PR #177.


## Implementation status (2026-12-16)

Implemented in the current stacked branch:
- Migration `0063_content_studio_employee_auth.sql`: employee accounts, opaque sessions, explicit property grants, authenticated reviewer FK, and a database trigger that rejects new fact-review audit rows without `reviewer_user_id`.
- Scrypt password hash helpers, login normalization, opaque 256-bit session/CSRF tokens, SHA-256 token hashing and timing-safe token/password comparisons.
- One-time initial admin bootstrap command: `npm run auth:bootstrap-admin -- <login> <display-name>`; password is read from hidden TTY input or stdin and is never accepted as a command-line argument.
- Login/session/logout endpoints, same-origin checks, HttpOnly session cookie, CSRF token cookie/header validation, login throttling, and prior-session revocation on re-login.
- Admin user list/create/deactivate endpoints; deactivation revokes all active sessions and the UI prevents self-deactivation.
- Admin property grant/revoke endpoints.
- Authenticated PKP fact/evidence listing, confirm/reject, and audit history. The server derives reviewer identity from the authenticated session and persists it in `reviewer_user_id`.
- Basic employee UI for login/logout, fact review, evidence, audit history, user provisioning and property grants.
- Loopback-only startup guard until the remaining application routes are protected.

Still pending before any network/LAN deployment:
- Extend property-scoped access to remaining routes: draft generation, competitor research, promotion intelligence, experiment data, and write operations currently remain admin-only.
- Add a dedicated employee workflow for selecting an authorized property and filtered object lists; the unscoped `/api/objects` collection remains admin-only.
- HTTPS termination and `Secure` cookie enforcement for a supported trusted deployment boundary.
- Admin-only source-access review UI/API and broader user/property administration UX.
- Session expiry cleanup and operational security monitoring.

The current server is intentionally restricted to `127.0.0.1`, `localhost`, or `::1`. The current HTTP cookie omits `Secure` only because the supported deployment is loopback HTTP; this must not be changed into a public/network deployment without the remaining controls.

### Passport-to-property binding — implemented follow-up

The passport workflow is now a narrow exception to the legacy admin-only mutation policy:
- GET /api/properties/accessible requires a session; admins see existing properties and non-admin employees see only properties explicitly granted to them.
- Passport upload requires admin or reviewer, CSRF, a selected existing property, and an explicit property grant for reviewers. The server persists that property ID during the upload insert.
- Passport review resolves the property ID from the stored passport row. Client-supplied property IDs are ignored; reviewers must hold a grant for the stored property.
- GET /api/properties/:propertyId/passports and GET /api/passports/:passportId require a session and property authorization. Unknown and ungranted resources return 404.
- Migration 0064 adds NOT VALID check/FK constraints so new passport rows cannot be unbound or reference a nonexistent property while legacy rows remain preserved for controlled reconciliation.
- The publication form uses the authenticated accessible-property list rather than asking employees to type UUIDs.
- Reviewer draft generation is now enabled for an explicitly granted property: `POST /api/draft` requires an authenticated admin/reviewer session, CSRF, an exact match between `X-Property-ID` and the body `propertyId`, and a current reviewer property grant. The generation service verifies the reviewed passport snapshot and PKP facts before model invocation; `PostgresContentStudioStore.saveDraft` rechecks active employee/role, grant, canonical property, exact reviewed passport snapshot and PKP facts inside the final transaction, then commits content versions and the generation audit together. A two-session PostgreSQL regression covers concurrent grant revocation during final save. This is focused regression evidence, not independent security sign-off.

