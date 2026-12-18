BEGIN;

CREATE TABLE content_studio_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  login_normalized text NOT NULL UNIQUE
    CHECK (length(login_normalized) BETWEEN 3 AND 80 AND login_normalized = lower(trim(login_normalized))),
  display_name text NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 120),
  password_hash text NOT NULL CHECK (length(password_hash) BETWEEN 80 AND 512),
  role text NOT NULL CHECK (role IN ('admin','reviewer','reader')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE INDEX content_studio_users_active_login_idx
  ON content_studio_users(login_normalized) WHERE is_active = true;

CREATE TABLE content_studio_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES content_studio_users(id) ON DELETE CASCADE,
  token_hash char(64) NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  csrf_token_hash char(64) NOT NULL CHECK (csrf_token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at > created_at)
);

CREATE INDEX content_studio_sessions_user_active_idx
  ON content_studio_sessions(user_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE INDEX content_studio_sessions_expiry_idx
  ON content_studio_sessions(expires_at)
  WHERE revoked_at IS NULL;

CREATE TABLE content_studio_property_grants (
  user_id uuid NOT NULL REFERENCES content_studio_users(id) ON DELETE CASCADE,
  property_id uuid NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  granted_by uuid NOT NULL REFERENCES content_studio_users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, property_id)
);

CREATE INDEX content_studio_property_grants_property_idx
  ON content_studio_property_grants(property_id, user_id);

-- Keep the legacy text reviewer_id for historical compatibility while binding
-- new authenticated reviews to a real employee identity.
ALTER TABLE property_fact_reviews
  ADD COLUMN reviewer_user_id uuid REFERENCES content_studio_users(id) ON DELETE RESTRICT;

CREATE INDEX property_fact_reviews_reviewer_user_idx
  ON property_fact_reviews(reviewer_user_id, created_at DESC)
  WHERE reviewer_user_id IS NOT NULL;

COMMENT ON TABLE content_studio_users IS
  'Provisioned Content Studio employees. There is deliberately no public self-registration.';
COMMENT ON TABLE content_studio_sessions IS
  'Opaque server-side sessions; only SHA-256 token and CSRF token hashes are persisted.';
COMMENT ON TABLE content_studio_property_grants IS
  'Explicit per-user property authorization. Knowing a property UUID does not grant access.';
COMMENT ON COLUMN property_fact_reviews.reviewer_user_id IS
  'Authenticated employee identity for new reviews; reviewer_id remains as a legacy display/audit field.';

CREATE FUNCTION require_property_fact_review_employee()
RETURNS trigger
LANGUAGE plpgsql
AS $fn$
BEGIN
  IF NEW.reviewer_user_id IS NULL THEN
    RAISE EXCEPTION 'property fact review requires an authenticated employee identity';
  END IF;
  RETURN NEW;
END;
$fn$;

CREATE TRIGGER property_fact_reviews_require_employee
BEFORE INSERT ON property_fact_reviews
FOR EACH ROW EXECUTE FUNCTION require_property_fact_review_employee();

COMMIT;
