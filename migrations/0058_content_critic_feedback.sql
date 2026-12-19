BEGIN;

CREATE TABLE IF NOT EXISTS content_critic_feedback (
  id uuid PRIMARY KEY,
  content_version_id uuid NOT NULL REFERENCES content_versions(id) ON DELETE RESTRICT,
  issue_code text NOT NULL CHECK (length(issue_code) BETWEEN 1 AND 160),
  route text NOT NULL CHECK (route IN ('FACT','BUYER_STRATEGY','STRUCTURE','EXPRESSION','COMPLIANCE')),
  severity text NOT NULL CHECK (severity IN ('INFO','REVIEW','BLOCK')),
  excerpt text CHECK (excerpt IS NULL OR length(excerpt) <= 1200),
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 3000),
  suggested_action text NOT NULL CHECK (length(suggested_action) BETWEEN 1 AND 3000),
  decision text NOT NULL CHECK (decision IN ('ACCEPTED','REJECTED')),
  rationale text NOT NULL CHECK (length(rationale) BETWEEN 8 AND 1500),
  reviewer_label text NOT NULL CHECK (length(reviewer_label) BETWEEN 2 AND 120),
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS content_critic_feedback_version_history_idx
  ON content_critic_feedback(content_version_id, recorded_at DESC, id);
CREATE INDEX IF NOT EXISTS content_critic_feedback_issue_route_idx
  ON content_critic_feedback(issue_code, route, decision, recorded_at DESC);

CREATE OR REPLACE FUNCTION reject_content_critic_feedback_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Content critic feedback records are append-only';
END;
$$;

DROP TRIGGER IF EXISTS content_critic_feedback_immutable ON content_critic_feedback;
CREATE TRIGGER content_critic_feedback_immutable
BEFORE UPDATE OR DELETE ON content_critic_feedback
FOR EACH ROW EXECUTE FUNCTION reject_content_critic_feedback_mutation();

COMMIT;
