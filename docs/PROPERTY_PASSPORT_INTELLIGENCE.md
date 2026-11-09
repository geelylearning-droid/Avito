# Property Passport Intelligence

## Purpose

The Content Studio workflow is **property passport → persistent fact card → employee-confirmed facts → listing draft**. The parser is intentionally conservative: it accepts explicit labelled values and does not infer missing facts from narrative text.

## Implemented

- DOCX and UTF-8 TXT upload; PDF and OCR are not supported.
- Extracted values retain the original filename and paragraph/line quote.
- Repeated contradictory values are marked `CONFLICTING`; no value is silently selected.
- Each uploaded document is stored as immutable bytes with SHA-256, file metadata and the extraction snapshot.
- A persistent passport object stores extracted facts, explicit `MISSING` fields for required room count, area and price, and review status.
- Every employee confirmation or review change is written to an append-only event history with actor and timestamp.
- The UI requires a named employee and an explicit confirmation action before transferring selected fields into the listing form.
- API endpoints expose list, read, upload and fact-review operations under `/api/property-passports`.

## Fact status and trust boundary

- `EXTRACTED_UNCONFIRMED`: parsed from the source, not yet checked.
- `USER_CONFIRMED`: explicitly checked by a named employee; only this status is returned by the confirmed-facts read operation.
- `CONFLICTING`: source contains disagreeing values; cannot be confirmed without an explicit reviewed value.
- `MISSING`: required field was not found; it must be supplied and confirmed manually.
- `UNVERIFIED`: value is not approved for generation.

A passport object is not marked `READY` while any fact remains missing, conflicting, unverified or unconfirmed. The existing `POST /api/draft` generator has not yet been switched to consume the persistent passport object directly; the current UI still transfers confirmed values into the existing form. That direct handoff is the next integration task.

## Storage and safety

- Source document bytes and event history are append-only at the database level.
- Fact review state is mutable, but every change creates an immutable audit event.
- Upload limit: 10 MiB; extracted text limit: 100,000 characters.
- `DATABASE_URL` and migration `0055_property_passports.sql` are required for persistence. The migration is committed but has not been applied to production.
- “Паспорт объекта” means a property-information document, never a person's identity/passport document. Do not upload identity documents, personal IDs, phone numbers, bank details or access credentials.
- No Avito/CRM connection, publishing or account mutation is included.
