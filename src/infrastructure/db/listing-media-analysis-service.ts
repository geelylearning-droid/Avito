import { normalizeAssessment, type MediaQualityAnalyzer } from "../../application/content/media-quality-analyzer.js";

export class ListingMediaAnalysisService {
  constructor(
    private readonly db: { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> },
    private readonly analyzer: MediaQualityAnalyzer,
  ) {}

  async analyzePending(limit = 50): Promise<{ analyzed: number; failed: number }> {
    const r = await this.db.query(
      "SELECT id,source_url FROM listing_media WHERE source_url IS NOT NULL AND (quality_score IS NULL OR brightness_score IS NULL OR clutter_score IS NULL) ORDER BY captured_at DESC LIMIT $1",
      [limit],
    );
    let analyzed = 0;
    let failed = 0;
    for (const row of r.rows) {
      try {
        const assessment = normalizeAssessment(await this.analyzer.analyze({ mediaId:row.id, sourceUrl:row.source_url }));
        await this.db.query(
          "UPDATE listing_media SET quality_score=$2,brightness_score=$3,clutter_score=$4,width=COALESCE($5,width),height=COALESCE($6,height) WHERE id=$1",
          [row.id,assessment.qualityScore,assessment.brightnessScore,assessment.clutterScore,assessment.width ?? null,assessment.height ?? null],
        );
        analyzed += 1;
      } catch {
        failed += 1;
      }
    }
    return { analyzed, failed };
  }
}
