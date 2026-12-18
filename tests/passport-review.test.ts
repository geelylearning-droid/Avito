import test from "node:test";
import assert from "node:assert/strict";
import {
  PassportReviewError,
  requireReviewedPassportDocument,
  reviewPassportDocument,
} from "../src/application/content/passport-review.js";

class FakePassportDb {
  status = "EXTRACTED";
  propertyId: string | null = null;
  extractedFields = { city: "Воронеж", address: "г. Воронеж, ул. Кольцовская, д. 15" };
  reviewedFields: Record<string, string> | null = null;
  reviews: Array<{ reviewerUserId: string; propertyId: string; fields: Record<string, string> }> = [];

  async query(text: string, values: any[] = []): Promise<{ rows: any[] }> {
    if (text.startsWith("SELECT extracted_fields")) {
      const [passportId, propertyId] = values;
      return passportId === "passport-1" &&
        (this.status === "EXTRACTED" || (this.status === "REVIEWED" && this.propertyId === propertyId))
        ? { rows: [{ extracted_fields: this.extractedFields }] }
        : { rows: [] };
    }
    if (text.includes("INSERT INTO passport_document_reviews")) {
      const [passportId, propertyId, fields, reviewerUserId] = values;
      if (passportId !== "passport-1" ||
          !(this.status === "EXTRACTED" || (this.status === "REVIEWED" && this.propertyId === propertyId))) {
        return { rows: [] };
      }
      this.propertyId = propertyId;
      this.status = "REVIEWED";
      this.reviewedFields = JSON.parse(fields);
      this.reviews.push({ reviewerUserId, propertyId, fields: this.reviewedFields! });
      return { rows: [{ passport_id: passportId }] };
    }
    if (text.startsWith("SELECT id,reviewed_fields")) {
      const [passportId, propertyId] = values;
      return passportId === "passport-1" && this.propertyId === propertyId && this.status === "REVIEWED"
        ? { rows: [{ id: passportId, reviewed_fields: this.reviewedFields }] }
        : { rows: [] };
    }
    throw new Error("Unexpected SQL in passport review test: " + text);
  }
}

test("passport review gate blocks generation until employee confirms every extracted field", async () => {
  const db = new FakePassportDb();
  const reviewerUserId = "11111111-1111-4111-8111-111111111111";
  await assert.rejects(
    requireReviewedPassportDocument(db, "passport-1", "property-1", {
      city: "Воронеж",
      address: "г. Воронеж, ул. Кольцовская, д. 15",
    }),
    (error: unknown) => error instanceof PassportReviewError && error.statusCode === 409,
  );

  await assert.rejects(
    reviewPassportDocument(db, "passport-1", "property-1", { city: "Воронеж" }, reviewerUserId),
    /Не подтверждено поле паспорта: address/,
  );

  const confirmed = await reviewPassportDocument(db, "passport-1", "property-1", {
    city: "Воронеж",
    address: "г. Воронеж, ул. Кольцовская, д. 15",
  }, reviewerUserId);
  assert.deepEqual(confirmed, db.reviewedFields);
  assert.equal(db.reviews.length, 1);
  assert.equal(db.reviews[0]?.reviewerUserId, reviewerUserId);
  assert.equal(db.reviews[0]?.propertyId, "property-1");
  assert.deepEqual(db.reviews[0]?.fields, confirmed);

  assert.deepEqual(
    await requireReviewedPassportDocument(db, "passport-1", "property-1", confirmed),
    confirmed,
  );

  await assert.rejects(
    requireReviewedPassportDocument(db, "passport-1", "property-1", {
      ...confirmed,
      address: "г. Воронеж, другой адрес",
    }),
    /данные изменились/,
  );

  await assert.rejects(
    requireReviewedPassportDocument(db, "passport-1", "another-property", confirmed),
    (error: unknown) => error instanceof PassportReviewError && error.statusCode === 409,
  );
});
