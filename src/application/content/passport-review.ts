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
): Promise<Record<string, string>> {
  const existing = await db.query(
    "SELECT extracted_fields FROM passport_documents WHERE id=$1 AND (status='EXTRACTED' OR (status='REVIEWED' AND property_id=$2))",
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
    "UPDATE passport_documents SET property_id=$2,status='REVIEWED',reviewed_fields=$3::jsonb,reviewed_at=NOW() WHERE id=$1 AND (status='EXTRACTED' OR (status='REVIEWED' AND property_id=$2)) RETURNING id",
    [passportId, propertyId, JSON.stringify(confirmedFields)],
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

import { validateReviewedPassportFields, reviewedPassportFieldsMatch } from "./passport-import.js";
