# Passport Import — Publication workflow

## Purpose and ownership

Passport Import belongs to **Direction 1 — Publication**. It turns a text-only property passport into a reviewed set of property facts for the existing Content Studio generator. It is not a competitor-research step, does not call Avito or CRM, and does not publish or edit live listings.

## Workflow

1. An employee uploads a DOCX or PDF passport.
2. The server validates file extension, signature, MIME compatibility and size.
3. The extractor reads text only. It does not extract embedded images.
4. A deterministic label-based mapper proposes values for known form fields.
5. The employee checks the extracted text, edits proposed values and explicitly confirms each recognized field separately.
6. The server stores the exact reviewed field snapshot with status `REVIEWED`; the generation endpoint checks both this state and that submitted values still match the reviewed snapshot. If a value changes after review, generation is blocked until the employee reviews it again.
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

Migrations: `0059_passport_documents.sql` and `0060_passport_reviewed_fields.sql`.

The `passport_documents` record stores:
- original name, MIME type and byte size;
- SHA-256 digest and storage key;
- extracted text and deterministic field suggestions;
- parser version;
- status: `EXTRACTED`, `REVIEWED` or `REJECTED`;
- optional property ID and review timestamp.

The original file is stored under `CONTENT_STUDIO_MEDIA_DIR/passports/`. The property ID is not a foreign key in this table because the employee may upload a passport before the property draft has been persisted.

Extracted suggestions are **not verified facts**. The employee must confirm every recognized field individually. The exact confirmed values are stored in `reviewed_fields`; the generation endpoint checks that the referenced passport is in `REVIEWED` state, belongs to the submitted property ID and that submitted form values still match the reviewed snapshot. The resulting fact provenance is attributed to the operator and references the passport record.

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

- Apply migrations `0055`–`0060` in order for the complete photo + passport workflow.
- Configure `DATABASE_URL`.
- Configure persistent storage through `CONTENT_STUDIO_MEDIA_DIR`; ephemeral container storage is not durable.
- Runtime requirement: Node.js `>=22.13.0`.
- Do not connect Avito or CRM in this phase.
- Do not add OCR, automatic publication, competitor-photo downloading or bypasses for platform protections without a separate approved scope.

## Проверка сохранённого подтверждения

CI поднимает временный PostgreSQL и выполняет интеграционный тест миграций `0059`–`0060` и сохранённого снимка подтверждённых полей. Проверяется отказ до подтверждения, успешное прохождение после подтверждения, блокировка после изменения значения, повторное подтверждение исправленного значения и запрет использовать паспорт с другим объектом. Тест использует отдельную временную схему и удаляет её после выполнения; рабочая база данных не затрагивается.

## Сравнительная оценка парсеров

Текущая production-база: Mammoth для DOCX и PDF.js для текстовых PDF. Новый движок не подключать только на основании списка поддерживаемых форматов или заявлений README.

Сравнительный план для Dedoc, ground-truth требований, метрик качества и критериев принятия решения находится в [OPEN_SOURCE_REUSE_AUDIT_2026-12-17.md](OPEN_SOURCE_REUSE_AUDIT_2026-12-17.md). Тест пока не проведён: нужны обезличенные репрезентативные паспорта. До появления набора данных текущий парсер остаётся без изменений; OCR и автоматическое подтверждение фактов не добавляются.
