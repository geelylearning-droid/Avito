import assert from "node:assert/strict";
import test from "node:test";
import { PostgresCompetitorMediaStore } from "../src/infrastructure/db/postgres-competitor-media-store.js";

test("competitor gallery and every photo are saved in one transaction", async () => {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const client = {
    async query(sql: string, params?: unknown[]) {
      calls.push({ sql, params });
      if (sql.includes("SELECT id FROM competitor_listings")) {
        return { rows: [{ id: "listing-a" }], rowCount: 1 };
      }
      if (sql.includes("INSERT INTO competitor_listing_galleries")) {
        return { rows: [{ id: "gallery-a", observed_at: "2026-11-09T10:00:00.000Z" }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const db = {
    async query(sql: string, params?: unknown[]) { calls.push({ sql, params }); return { rows: [], rowCount: 0 }; },
    async connect() { return client; },
  };
  const store = new PostgresCompetitorMediaStore(db);
  const result = await store.saveGallery("listing-a", [{
    id: "photo-a", position: 1, originalName: "room.webp", mimeType: "image/webp",
    byteSize: 1024, sha256: "a".repeat(64), storageKey: "competitors/listing-a/gallery-a/photo-a.webp",
  }]);

  assert.equal(result.id, "gallery-a");
  assert.equal(result.count, 1);
  assert.equal(calls[0]?.sql, "BEGIN");
  assert.match(calls[1]?.sql ?? "", /FROM competitor_listings WHERE id=\$1 FOR UPDATE/);
  assert.match(calls[2]?.sql ?? "", /INSERT INTO competitor_listing_galleries/);
  assert.match(calls[3]?.sql ?? "", /INSERT INTO competitor_listing_media/);
  assert.equal(calls.at(-1)?.sql, "COMMIT");
});

test("competitor gallery upload rolls back when the parent listing does not exist", async () => {
  const calls: string[] = [];
  const client = {
    async query(sql: string) { calls.push(sql); return { rows: [], rowCount: 0 }; },
    release() {},
  };
  const db = { async query() { return { rows: [], rowCount: 0 }; }, async connect() { return client; } };
  const store = new PostgresCompetitorMediaStore(db);

  await assert.rejects(() => store.saveGallery("missing-listing", [{
    id: "photo-a", position: 1, originalName: "room.jpg", mimeType: "image/jpeg",
    byteSize: 1024, sha256: "b".repeat(64), storageKey: "competitors/missing/gallery/photo-a.jpg",
  }]), /Объявление конкурента не найдено/);
  assert.deepEqual(calls, [
    "BEGIN",
    "SELECT id FROM competitor_listings WHERE id=$1 FOR UPDATE",
    "ROLLBACK",
  ]);
});

test("competitor gallery reorder requires the complete requested set and swaps positions safely", async () => {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const client = {
    async query(sql: string, params?: unknown[]) {
      calls.push({ sql, params });
      if (sql.includes("SELECT id FROM competitor_listing_galleries")) return { rows: [{ id: "gallery-a" }], rowCount: 1 };
      if (sql.includes("SELECT id FROM competitor_listing_media")) return { rows: [{ id: "photo-b" }, { id: "photo-a" }], rowCount: 2 };
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const db = { async query() { return { rows: [], rowCount: 0 }; }, async connect() { return client; } };
  const store = new PostgresCompetitorMediaStore(db);

  assert.equal(await store.reorderGallery("gallery-a", ["photo-b", "photo-a"]), true);
  assert.equal(calls[0]?.sql, "BEGIN");
  assert.match(calls[3]?.sql ?? "", /position=position\+100000/);
  assert.deepEqual(calls.slice(4, 6).map(x => x.params?.slice(1)), [["photo-b", 1], ["photo-a", 2]]);
  assert.equal(calls.at(-1)?.sql, "COMMIT");
});

test("competitor cover selection is restricted to the target gallery", async () => {
  const calls: string[] = [];
  const client = {
    async query(sql: string) {
      calls.push(sql);
      if (sql.includes("SELECT id FROM competitor_listing_media")) return { rows: [{ id: "photo-a" }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const db = { async query() { return { rows: [], rowCount: 0 }; }, async connect() { return client; } };
  const store = new PostgresCompetitorMediaStore(db);

  assert.equal(await store.selectCover("gallery-a", "photo-a"), true);
  assert.equal(calls[0], "BEGIN");
  assert.match(calls[2] ?? "", /SET is_cover=FALSE WHERE gallery_id=\$1/);
  assert.match(calls[3] ?? "", /SET is_cover=TRUE WHERE gallery_id=\$1 AND id=\$2/);
  assert.equal(calls[4], "COMMIT");
});

test("competitor gallery reorder rejects a partial photo set without changing positions", async () => {
  const calls: string[] = [];
  const client = {
    async query(sql: string) {
      calls.push(sql);
      if (sql.includes("SELECT id FROM competitor_listing_galleries")) return { rows: [{ id: "gallery-a" }], rowCount: 1 };
      if (sql.includes("SELECT id FROM competitor_listing_media")) return { rows: [{ id: "photo-a" }, { id: "photo-b" }], rowCount: 2 };
      return { rows: [], rowCount: 1 };
    },
    release() {},
  };
  const db = { async query() { return { rows: [], rowCount: 0 }; }, async connect() { return client; } };
  const store = new PostgresCompetitorMediaStore(db);

  assert.equal(await store.reorderGallery("gallery-a", ["photo-a"]), false);
  assert.deepEqual(calls, [
    "BEGIN",
    "SELECT id FROM competitor_listing_galleries WHERE id=$1 FOR UPDATE",
    "SELECT id FROM competitor_listing_media WHERE gallery_id=$1 FOR UPDATE",
    "ROLLBACK",
  ]);
});

test("competitor photo assessments are persisted as visual observations", async () => {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const db = {
    async query(sql: string, params?: unknown[]) { calls.push({ sql, params }); return { rows: [], rowCount: 1 }; },
    async connect() { throw new Error("not used"); },
  };
  const store = new PostgresCompetitorMediaStore(db);
  await store.savePhotoAssessment("photo-a", {
    roomType: "KITCHEN", scene: "INTERIOR", visualQualityScore: 0.9,
    brightnessScore: 0.8, clutterScore: 0.2, attractivenessScore: 0.7,
    informationScore: 0.85, hasTextOverlay: false, hasWatermark: true,
    visualFeedback: "Светлая кухня, заметен водяной знак.", model: "gpt-4.1-mini",
  });
  assert.match(calls[0]?.sql ?? "", /analysis_status='COMPLETED'/);
  assert.equal(calls[0]?.params?.[1], "KITCHEN");
  assert.equal(calls[0]?.params?.[2], "INTERIOR");
  assert.equal(calls[0]?.params?.[10], "Светлая кухня, заметен водяной знак.");
  assert.equal(calls[0]?.params?.[11], "gpt-4.1-mini");
});

test("failed competitor photo analysis records a bounded error", async () => {
  const calls: Array<{ sql: string; params?: unknown[] }> = [];
  const db = {
    async query(sql: string, params?: unknown[]) { calls.push({ sql, params }); return { rows: [], rowCount: 1 }; },
    async connect() { throw new Error("not used"); },
  };
  const store = new PostgresCompetitorMediaStore(db);
  await store.markPhotoAnalysisFailed("photo-a", "x".repeat(1500));
  assert.match(calls[0]?.sql ?? "", /analysis_status='FAILED'/);
  assert.equal(String(calls[0]?.params?.[1]).length, 1000);
});

test("latest visual observations join the latest gallery with the latest listing snapshot", async () => {
  let sql = "";
  let params: unknown[] | undefined;
  const db = {
    async query(query: string, values?: unknown[]) {
      sql = query; params = values;
      return { rows: [{
        listing_id:"listing-a",city:"Казань",property_type:"Квартира",rooms:2,district:"Центр",
        area_sqm:"55",price_rub:"9000000",observed_at:"2026-11-09T10:00:00.000Z",
        photo_id:"photo-a",position:1,is_cover:true,analysis_status:"COMPLETED",room_type:"KITCHEN",
        scene:"INTERIOR",visual_quality_score:"0.9",brightness_score:"0.8",clutter_score:"0.2",
        attractiveness_score:"0.75",information_score:"0.85",has_text_overlay:false,has_watermark:true,
      }],rowCount:1 };
    },
    async connect() { throw new Error("not used"); },
  };
  const store = new PostgresCompetitorMediaStore(db);
  const rows = await store.getLatestVisualObservations(5000);
  assert.match(sql,/DISTINCT ON \(competitor_listing_id\)/);
  assert.match(sql,/latest_gallery/);
  assert.match(sql,/latest_snapshot/);
  assert.equal(params?.[0],5000);
  assert.equal(rows[0]?.listingId,"listing-a");
  assert.equal(rows[0]?.roomType,"KITCHEN");
  assert.equal(rows[0]?.visualQualityScore,0.9);
  assert.equal(rows[0]?.hasWatermark,true);
});
