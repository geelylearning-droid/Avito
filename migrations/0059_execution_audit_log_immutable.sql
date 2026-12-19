BEGIN;

CREATE OR REPLACE FUNCTION prevent_execution_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'execution_audit_log is append-only; corrections must be recorded as new events';
END;
$$;

CREATE TRIGGER execution_audit_log_immutable
BEFORE UPDATE OR DELETE ON execution_audit_log
FOR EACH ROW
EXECUTE FUNCTION prevent_execution_audit_log_mutation();

COMMIT;
