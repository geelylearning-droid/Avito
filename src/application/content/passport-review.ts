import { validateReviewedPassportFields, reviewedPassportFieldsMatch } from "./passport-import.js";

export interface PassportReviewQueryable {
  query(text: string, values?: any[]): Promise<{ rows: any[] }>;
}

export class PassportReviewError extends Error {
  constructor(message: string, readonly statusCode: 400 | 409) {
    super(message);
    this.name = "PassportReviewError";
  }
}

/** Persist the exact values an employee reviewed for this passport and property. */
export async function reviewPassportDocument(
  db: PassportReviewQueryable,
  passportId: string,
  propertyId: string,
  submittedFields: unknown,
  reviewerUserId: string,
): Promise<Record<string, string>> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reviewerUserId)) {
    throw new PassportReviewError("Не удалось определить подтверждённого сотрудника", 400);
  }
  const existing = await db.query(
    "SELECT extracted_fields FROM passport_documents WHERE id=$1 AND property_id=$2 AND (status='EXTRACTED' OR status='REVIEWED')",
    [passportId, propertyId],
  );
  if (!existing.rows.length) {
    throw new PassportReviewError("Паспорт не найден или уже проверен для другого объекта", 409);
  }

  let confirmedFields: Record<string, string>;
  try {
    confirmedFields = validateReviewedPassportFields(
      (existing.rows[0]!.extracted_fields ?? {}) as Record<string, string>,
      submittedFields,
    );
  } catch (error) {
    throw new PassportReviewError(
      error instanceof Error ? error.message : "Не удалось проверить поля паспорта",
      400,
    );
  }

  const updated = await db.query(
    `WITH reviewer AS MATERIALIZED (
       SELECT id,role FROM content_studio_users
       WHERE id=$4::uuid AND is_active=true AND role IN ('admin','reviewer')
       FOR SHARE
     ), grant_lock AS MATERIALIZED (
       SELECT g.user_id
       FROM content_studio_property_grants g
       JOIN reviewer r ON r.role='reviewer' AND g.user_id=r.id
       WHERE g.property_id=$2::uuid
       FOR SHARE OF g
     ), authorized AS MATERIALIZED (
       SELECT id FROM reviewer WHERE role='admin'
       UNION ALL
       SELECT user_id FROM grant_lock
     ), property_lock AS MATERIALIZED (
       SELECT p.id FROM properties p
       JOIN authorized a ON true
       WHERE p.id=$2::uuid
       FOR KEY SHARE OF p
     ), updated AS (
       UPDATE passport_documents
       SET status='REVIEWED',reviewed_fields=$3::jsonb,reviewed_at=NOW()
       FROM property_lock
       WHERE passport_documents.id=$1::uuid
         AND passport_documents.property_id=$2::uuid
         AND (passport_documents.status='EXTRACTED' OR passport_documents.status='REVIEWED')
       RETURNING passport_documents.id,passport_documents.property_id,passport_documents.reviewed_fields
     )
     INSERT INTO passport_document_reviews(passport_id,property_id,reviewer_user_id,decision,reviewed_fields)
     SELECT id,property_id,$4::uuid,'CONFIRM_EXTRACTED_FIELDS',reviewed_fields
     FROM updated
     RETURNING passport_id`,
    [passportId, propertyId, JSON.stringify(confirmedFields), reviewerUserId],
  );
  if (!updated.rows.length) {
    throw new PassportReviewError("Не удалось сохранить подтверждение паспорта", 409);
  }
  return confirmedFields;
}

/** Gate draft generation on a persisted, unchanged employee-reviewed snapshot. */
export async function requireReviewedPassportDocument(
  db: PassportReviewQueryable,
  passportId: string,
  propertyId: string,
  submittedFields: Record<string, unknown>,
): Promise<Record<string, string>> {
  const reviewed = await db.query(
    "SELECT id,reviewed_fields FROM passport_documents WHERE id=$1 AND property_id=$2 AND status='REVIEWED'",
    [passportId, propertyId],
  );
  if (!reviewed.rows.length) {
    throw new PassportReviewError("Сначала проверьте паспорт и подтвердите извлечённые сведения", 409);
  }
  const reviewedFields = (reviewed.rows[0]!.reviewed_fields ?? {}) as Record<string, string>;
  if (!Object.keys(reviewedFields).length || !reviewedPassportFieldsMatch(reviewedFields, submittedFields)) {
    throw new PassportReviewError("Нет актуального снимка подтверждённых полей или данные изменились. Повторно сверьте паспорт перед генерацией.", 409);
  }
  return reviewedFields;
}
