# Property Passport Intelligence

## Purpose

The Content Studio workflow is **property passport → persistent fact card → employee-confirmed facts → listing draft**. The parser is intentionally conservative: it accepts explicit labelled values and does not infer missing facts from narrative text.

## Implemented

- DOCX, text-layer PDF, scanned PDF with Russian/English OCR, and UTF-8 TXT upload; OCR confidence and page provenance are retained.
- Extracted values retain the original filename, source quote, page/paragraph, extraction method and OCR confidence where applicable.
- Repeated contradictory values are marked `CONFLICTING`; no value is silently selected.
- Each uploaded document is stored as immutable bytes with SHA-256, file metadata and the extraction snapshot.
- A persistent passport object stores extracted facts, explicit `MISSING` fields for required room count, area and price, and review status.
- Every employee confirmation or review change is written to an append-only event history with actor and timestamp.
- The UI lets an employee correct extracted values, resolve detected conflicts, fill suggested missing fields and explicitly confirm selected facts under their name.
- The `POST /api/draft` route accepts `propertyPassportId`, reloads the object server-side, and builds generator input only from facts whose status is `USER_CONFIRMED`. Client-supplied factual form values are ignored on this path.
- Generator output records whether it came from `CONFIRMED_PROPERTY_PASSPORT` or `MANUAL_FORM`; the provenance references the persistent passport object.
- API endpoints expose list, read, upload and fact-review operations under `/api/property-passports`.

## Fact status and trust boundary

- `EXTRACTED_UNCONFIRMED`: parsed from the source, not yet checked.
- `USER_CONFIRMED`: explicitly checked by a named employee; only this status is used as factual generator input.
- `CONFLICTING`: source contains disagreeing values; cannot be used until an explicit reviewed value is confirmed.
- `MISSING`: required field was not found; it is not passed to the generator.
- `UNVERIFIED`: value is not approved for generation.

The generator can create a partial draft from confirmed facts; it does not invent missing characteristics. A partial object may remain in `NEEDS_REVIEW` or `BLOCKED` while missing/conflicting/unverified fields remain. The UI supports correction of extracted values, explicit resolution of detected conflicts and entry of the suggested missing fields (rooms, area and price); arbitrary complex table mapping remains incomplete.

## Storage and safety

- Source document bytes and event history are append-only at the database level.
- Fact review state is mutable, but every change creates an immutable audit event.
- Upload limit: 10 MiB; PDF limit: 200 pages; extracted text limit: 100,000 characters. OCR runs in the application process; language data can be self-hosted with `TESSDATA_PATH`.
- `DATABASE_URL` and migration `0055_property_passports.sql` are required for persistence. The migration is committed but has not been applied to production.
- “Паспорт объекта” means a property-information document, never a person's identity/passport document. Do not upload identity documents, personal IDs, phone numbers, bank details or access credentials.
- No Avito/CRM connection, publishing or account mutation is included.


## Preferred input format and separate photographs

The preferred source is a text-only DOCX with clearly labelled facts and simple label/value tables. TXT is supported; PDF is an optional source, and scanned PDFs may take longer because OCR is a fallback. The DOCX parser does not extract embedded photographs, diagrams or floorplan images. This is intentional: photographs are uploaded separately.

The photo intake has a separate multiple-file picker and a folder picker. The current first-release photo review sends selected images to the configured OpenAI Vision endpoint for temporary analysis; it does not persist them as object assets or link them to the passport. Permanent object photo storage and order/version management are a later media-library step.

The project distinguishes the logical **complex passport** (shared building/complex facts) from the **property passport** (facts of an individual unit). Their fact sets must be merged only by explicit provenance-aware rules; a complex-level value must never be guessed as a unit-level fact. The current upload flow reads one source document at a time; separate storage and merging of both passport types remains future work.

See `docs/PASSPORT_AND_MEDIA_WORKFLOW.md` for the intake contract.
