# Passport Import — Publication workflow

## Purpose and ownership

Passport Import belongs to **Direction 1 — Publication**. It turns a text-only property passport into a reviewed set of property facts for the existing Content Studio generator. It is not a competitor-research step, does not call Avito or CRM, and does not publish or edit live listings.

## Workflow

1. An employee uploads a DOCX or PDF passport.
2. The server validates file extension, signature, MIME compatibility and size.
3. The extractor reads text only. It does not extract embedded images.
4. A deterministic label-based mapper proposes values for known form fields.
5. The employee checks the extracted text, edits the proposed values and explicitly confirms the review.
6. The server records the passport as `REVIEWED`; the generation endpoint independently checks this state before accepting `passportId`.
7. The existing content pipeline generates title/description variants from the reviewed form values.
8. The system reports a **basic preparation checklist** for employee review. It does not claim that the listing is published or that every Avito compliance rule has been checked.

## File and parser limits

- Supported: `.docx` and text-based `.pdf`.
- Maximum upload: 10 MiB.
- PDF maximum: 100 pages.
- Maximum extracted text: 1 MiB.
- Scanned PDFs without a text layer are rejected. OCR is deliberately out of scope.
- Photos are uploaded separately through the existing Photo Intelligence workflow.
- DOCX/PDF embedded images are ignored.
- Unsupported or malformed documents fail closed; the generator does not infer missing property facts.

Parser libraries:
- Mammoth for DOCX text extraction.
- PDF.js legacy Node build for PDF text extraction.

The parser version is stored with each imported document so future extraction changes can be distinguished.

## Data and provenance

Migration: `0059_passport_documents.sql`.

The `passport_documents` record stores:
- original name, MIME type and byte size;
- SHA-256 digest and storage key;
- extracted text and deterministic field suggestions;
- parser version;
- status: `EXTRACTED`, `REVIEWED` or `REJECTED`;
- optional property ID and review timestamp.

The original file is stored under `CONTENT_STUDIO_MEDIA_DIR/passports/`. The property ID is not a foreign key in this table because the employee may upload a passport before the property draft has been persisted.

Extracted suggestions are **not verified facts**. The employee must confirm the data before generation. The generation endpoint checks that the referenced passport is in `REVIEWED` state and belongs to the submitted property ID. The resulting fact provenance is attributed to the operator and references the passport record.

City, district and search intent are persisted in the property's JSON source payload; they must not be discarded when the draft is saved and reloaded.

## Availability and preparation checklist

The property status defaults to `UNKNOWN`. An employee must explicitly set `AVAILABLE` to satisfy the basic availability check; `RESERVED` and `SOLD` remain blockers.

The current checklist checks:
- availability is explicitly confirmed as available;
- a positive price is present;
- at least one generated text variant passed content validation;
- at least one property photo is stored.

A passing checklist means **ready for final employee review only**. It is not a substitute for the full publication preflight, legal/platform compliance review, final media review, human approval or live publication.

## Operational requirements

- Apply migrations `0055`–`0059` in order for the complete photo + passport workflow.
- Configure `DATABASE_URL`.
- Configure persistent storage through `CONTENT_STUDIO_MEDIA_DIR`; ephemeral container storage is not durable.
- Runtime requirement: Node.js `>=22.13.0`.
- Do not connect Avito or CRM in this phase.
- Do not add OCR, automatic publication, competitor-photo downloading or bypasses for platform protections without a separate approved scope.
