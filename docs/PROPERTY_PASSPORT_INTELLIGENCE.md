# Property Passport Intelligence

## Intended workflow

**Text-only property passport (DOCX) → extracted fact card → employee review → confirmed facts → listing draft.**

The passport contains property facts only. It does not contain listing photos, screenshots, floorplan images or other media. Photos are selected separately from the employee's computer or from a folder in the Photo Intelligence section.

## Document format policy

- DOCX is the primary and recommended format. The parser reads ordinary Word paragraphs and simple label/value tables.
- Searchable PDF with a selectable text layer is accepted as a convenience.
- Scanned/image-only PDF is not OCR'd. Convert it to DOCX with selectable text before upload. This deliberately avoids a heavyweight OCR runtime that is not needed for the agreed workflow.
- UTF-8 TXT is available for simple imports.
- Embedded DOCX images are ignored; there is no requirement to extract them.
- The parser does not infer missing property facts from advertising prose.

## Implemented

- DOCX, searchable PDF and UTF-8 TXT upload with filename and paragraph/page provenance.
- Basic two-column and paired label/value table rows are converted into labelled source rows.
- Extracted values retain the original filename, source quote, paragraph/page and extraction method.
- Repeated contradictory values are marked `CONFLICTING`; no value is silently selected.
- Each uploaded document is stored with SHA-256, file metadata and the extraction snapshot.
- A persistent passport object stores extracted facts, explicit `MISSING` fields for required room count, area and price, and review status.
- Every employee confirmation or review change is written to an append-only event history with actor and timestamp.
- The UI lets an employee correct extracted values, resolve detected conflicts, fill suggested missing fields and explicitly confirm selected facts under their name.
- The `POST /api/draft` route accepts `propertyPassportId`, reloads the object server-side, and builds generator input only from facts whose status is `USER_CONFIRMED`. Client-supplied factual form values are ignored on this path.
- Generator output records whether it came from `CONFIRMED_PROPERTY_PASSPORT` or `MANUAL_FORM`; provenance references the persistent passport object.
- API endpoints expose list, read, upload and fact-review operations under `/api/property-passports`.

## Fact status and trust boundary

- `EXTRACTED_UNCONFIRMED`: parsed from the source, not yet checked.
- `USER_CONFIRMED`: explicitly checked by a named employee; only this status is used as factual generator input.
- `CONFLICTING`: source contains disagreeing values; cannot be used until an explicit reviewed value is confirmed.
- `MISSING`: required field was not found; it is not passed to the generator.
- `UNVERIFIED`: value is not approved for generation.

The generator can create a partial draft from confirmed facts; it does not invent missing characteristics. A partial object may remain in `NEEDS_REVIEW` or `BLOCKED` while missing/conflicting/unverified fields remain. Basic table mapping is supported; arbitrary merged and complex multi-column layouts still need review.

## Limits and safety

- Upload limit: 10 MiB; PDF limit: 200 pages; extracted text limit: 100,000 characters.
- `DATABASE_URL` and migration `0055_property_passports.sql` are required for persistence. The migration is committed but has not been applied to production.
- “Паспорт объекта” means a property-information document, never a person's identity/passport document. Do not upload identity documents, personal IDs, phone numbers, bank details or access credentials.
- No Avito/CRM connection, publishing or account mutation is included.
