# P1.3 real-material evaluation protocol

## Purpose

Evaluate two advisory safeguards before operator acceptance:

1. Model-assisted visible-text extraction and numeric-overlay review on new-build media.
2. Three-word phrase-overlap review across different lots in a multi-lot series.

This protocol is an evaluation plan, not evidence that either safeguard has already met its targets. No real-agency benchmark data is currently committed to this repository.

## Data handling

- Use only agency/developer materials for which the agency has permission to process and review the media and listing text.
- Remove buyer, seller, employee and contact details, account identifiers, access tokens, QR codes that resolve to private records, and any unrelated personal data.
- Keep source images and full listing text in a private, access-controlled location. Do not commit them to GitHub or include them in public CI fixtures.
- Record a neutral sample ID, source type, media kind, lot scope, and reviewer label. Do not record names or phone numbers.
- If rights or permission are unclear, exclude the sample.
- Store only aggregate results and synthetic regression cases in the repository.

## A. Visible-text extraction evaluation

### Sample composition

Target 24–30 rights-cleared images from actual new-build workflows, with a balanced mix:

- Unit and typical floor plans with native labels and dimensions.
- Developer renders and promotional creatives with added text.
- Real construction, facade, interior or location images with visible signs/labels.
- Images with no readable text, very small text, compression, glare or partial cropping.

Avoid selecting only clean examples. Include difficult but realistic samples.

### Human reference labels

For each image, two reviewers independently record:

- Every clearly legible text snippet, preserving digits, decimal separators and units.
- Critical numeric tokens: area, floor, price, deadline/date and other property-specific values.
- Whether text is native to the plan/document or an added promotional overlay.
- Whether a watermark/brand mark is present.
- Whether a human can reliably read the text at the same display size used by the operator.

Resolve disagreements by checking the original at full resolution. Mark genuinely unreadable text as unreadable; do not guess.

### Metrics

Report separately by media kind:

- Critical numeric-token recall: correctly extracted reference numbers / all legible reference numbers.
- Exact snippet precision: extracted snippets matching the human reference / all extracted snippets.
- Overlay recall and precision against human labels.
- False numeric alerts: extracted numeric tokens not present in the human reference or relevant trusted fact set.
- Unreadable-image handling: whether uncertain text is omitted rather than reconstructed.

A number matching a passport fact is not proof that the image label is correct. The original image and primary source remain authoritative.

### Proposed evaluation gates (not yet validated)

Use these as initial decision targets, not as claims about current performance:

- At least 95% recall for clearly legible critical numeric tokens.
- At least 90% recall for clearly visible promotional overlays.
- At least 80% precision for extracted snippets, reported alongside recall.
- No fabricated/reconstructed digits in the adjudicated sample.

If the current model misses these targets, classify failure types first (small text, blur, rotation, contrast, language, layout). Only then compare a dedicated OCR engine on the same held-out sample. Do not add an OCR dependency based on a handful of anecdotes.

## B. Series text-similarity evaluation

### Sample composition

Target at least 30 cross-lot text pairs from real multi-lot series, ideally covering several developments and different copywriters. Human reviewers label each pair as:

- `DUPLICATE_OR_FIELD_SWAP`: materially the same description with only lot-specific values or minor wording changed.
- `SHARED_PROJECT_BOILERPLATE`: legitimate common project/location information, but the lot-specific body is materially different.
- `DISTINCT`: independently written descriptions with different structure and argumentation.
- `INSUFFICIENT`: too little text or not comparable.

Include pairs with similar facts but distinct writing, and pairs with different facts but nearly copied wording. Do not create the benchmark only from obvious duplicates.

### Metrics and calibration

- Precision and recall for `DUPLICATE_OR_FIELD_SWAP` are the primary measures.
- Track false positives on `SHARED_PROJECT_BOILERPLATE` separately.
- Track missed duplicates where facts were changed or sentences reordered.
- Report results by development and copywriter where sample size permits.
- Tune phrase-overlap thresholds on a calibration subset; report final metrics on a held-out subset. Never tune and report on the same pairs.
- Keep the current warning advisory. Do not turn similarity into a publication block or a method to evade Avito duplicate controls.

### Proposed evaluation gates (not yet validated)

Initial targets for the human-labelled held-out set:

- Recall of `DUPLICATE_OR_FIELD_SWAP` at least 90%.
- Precision of `DUPLICATE_OR_FIELD_SWAP` at least 80%.
- False-positive rate on `SHARED_PROJECT_BOILERPLATE` no more than 20%.

If the sample is too small to support meaningful precision/recall, report counts and confidence intervals and keep the result explicitly inconclusive.

## C. Evaluation record

For each run, record:

- Evaluation date and neutral benchmark version.
- Model/provider and model version, prompt version/hash, and application commit.
- Number of images and text pairs, with counts by class.
- Raw confusion counts (TP, FP, FN, TN) and derived metrics.
- Top failure examples by neutral sample ID and failure type.
- Reviewer disagreement rate and adjudication notes.
- Decision: keep current model-assisted extraction, trial dedicated OCR, adjust similarity threshold, or leave safeguard unchanged.
- Limitations and owner approval.

Do not store source images or full listing copy in the Git repository.

## D. Operator acceptance checklist

The operator should complete the workflow on one representative, rights-cleared new-build passport with at least two lots and a realistic gallery:

- Verify selected-lot facts do not leak into another lot's draft.
- Confirm that differentiating facts appear only when supported by the passport.
- Review cross-description warnings, including a copied-text/field-swap pair and a shared-boilerplate pair.
- Verify extracted text against the original image, including a no-text image and an image with promotional overlay.
- Confirm that unknown rights, watermarks, visualizations and unsupported claims remain review items.
- Confirm that missing media produces a request, never an invented asset.
- Confirm no listing is published and no Avito/CRM mutation occurs during this acceptance.

Record PASS / FAIL / NOT_TESTED for each item, evidence reference, operator role, date and blocking issue. P1.3 is not complete until this acceptance is recorded.

## Current status

The implementation and CI coverage are in place, but the real-material benchmark has not been run because no rights-cleared, anonymized agency sample set has been supplied in this workstream. Therefore OCR quality, similarity thresholds and operator acceptance remain NOT_TESTED. Do not mark P1.3 complete until the evidence exists.
