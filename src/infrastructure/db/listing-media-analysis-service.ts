import { normalizeAssessment, type MediaQualityAnalyzer } from "../../application/content/media-quality-analyzer.js";

export class ListingMediaAnalysisService {
  constructor(
    private readonly db: { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> },
    private readonly analyzer: MediaQualityAnalyzer,
  ) {}

  async analyzePending(limit = 50, listingIds?: readonly string[]): Promise<{ analyzed: number; failed: number }> {
    if (listingIds && listingIds.length === 0) return { analyzed: 0, failed: 0 };
    const r = await this.db.query(
      `SELECT id,source_url FROM listing_media
       WHERE source_url IS NOT NULL
         AND analysis_attempts < 3
         AND (quality_score IS NULL OR brightness_score IS NULL OR clutter_score IS NULL OR photo_role IS NULL)
         AND ($2::uuid[] IS NULL OR listing_id = ANY($2::uuid[]))
       ORDER BY captured_at DESC LIMIT $1`,
      [limit, listingIds ? [...listingIds] : null],
    );
    let analyzed = 0;
    let failed = 0;
    for (const row of r.rows) {
      try {
        const assessment = normalizeAssessment(await this.analyzer.analyze({ mediaId:row.id, sourceUrl:row.source_url }));
        await this.db.query(
          "UPDATE listing_media SET quality_score=$2,brightness_score=$3,clutter_score=$4,width=COALESCE($5,width),height=COALESCE($6,height),scene=$7,photo_role=$8,has_text_overlay=$9,has_watermark=$10,attractiveness_score=$11,information_score=$12,visual_feedback=$13 WHERE id=$1",
          [row.id,assessment.qualityScore,assessment.brightnessScore,assessment.clutterScore,assessment.width ?? null,assessment.height ?? null,
           assessment.scene ?? null,assessment.photoRole ?? null,assessment.hasTextOverlay ?? null,assessment.hasWatermark ?? null,
           assessment.attractivenessScore ?? null,assessment.informationScore ?? null,assessment.visualFeedback ?? null],
        );
        await this.db.query("UPDATE listing_media SET analysis_attempts=analysis_attempts+1,last_analysis_error=NULL,last_analysis_at=NOW() WHERE id=$1", [row.id]);
        analyzed += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message.slice(0,500) : "media_analysis_failed";
        await this.db.query("UPDATE listing_media SET analysis_attempts=analysis_attempts+1,last_analysis_error=$2,last_analysis_at=NOW() WHERE id=$1", [row.id,message]);
        failed += 1;
      }
    }
    return { analyzed, failed };
  }
}
