BEGIN;

CREATE TABLE property_fact_review_nonces (
  nonce uuid PRIMARY KEY,
  reviewer_id text NOT NULL CHECK (length(trim(reviewer_id)) BETWEEN 1 AND 160),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX property_fact_review_nonces_expiry_idx
  ON property_fact_review_nonces(expires_at);

COMMENT ON TABLE property_fact_review_nonces IS
  'One-time trusted-proxy assertion nonces. Expired rows may be pruned after their validity window.';

COMMIT;
