BEGIN;

-- One public-facing operator profile for the current single-operator Content Studio.
-- This is intentionally not a staff/user table; multi-user identity is deferred.
CREATE TABLE IF NOT EXISTS content_studio_agent_profile (
  profile_key text PRIMARY KEY CHECK (profile_key = 'default'),
  full_name text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 120),
  role text NOT NULL CHECK (char_length(btrim(role)) BETWEEN 2 AND 120),
  company_name text CHECK (company_name IS NULL OR char_length(btrim(company_name)) BETWEEN 2 AND 160),
  responsibility text NOT NULL CHECK (char_length(btrim(responsibility)) BETWEEN 5 AND 240),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
