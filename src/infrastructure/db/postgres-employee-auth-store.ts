import { normalizeEmployeeLogin } from "../../application/auth/employee-auth-crypto.js";

export type EmployeeRole = "admin" | "reviewer" | "reader";

export interface EmployeeAuthDb {
  query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount?: number | null }>;
}

export interface EmployeeAccount {
  id: string;
  login: string;
  displayName: string;
  role: EmployeeRole;
  passwordHash: string;
  isActive: boolean;
}

export interface AuthenticatedEmployee {
  id: string;
  login: string;
  displayName: string;
  role: EmployeeRole;
}

export interface EmployeeSession {
  sessionId: string;
  user: AuthenticatedEmployee;
  csrfTokenHash: string;
  expiresAt: string;
}

export class PostgresEmployeeAuthStore {
  constructor(private readonly db: EmployeeAuthDb) {}

  async createInitialAdmin(input: {
    login: string;
    displayName: string;
    passwordHash: string;
  }): Promise<AuthenticatedEmployee> {
    const login = normalizeEmployeeLogin(input.login);
    const displayName = input.displayName.trim();
    if (!displayName || displayName.length > 120) throw new Error("displayName must contain 1–120 characters.");
    if (!/^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]{20,30}\$[A-Za-z0-9_-]{80,100}$/.test(input.passwordHash)) {
      throw new Error("passwordHash must use the supported scrypt password format.");
    }
    const result = await this.db.query(
      `WITH bootstrap_lock AS MATERIALIZED (
         SELECT pg_advisory_xact_lock(761829342)
       ), inserted AS (
         INSERT INTO content_studio_users(login_normalized, display_name, password_hash, role)
         SELECT $1, $2, $3, 'admin'
         FROM bootstrap_lock
         WHERE NOT EXISTS (
           SELECT 1 FROM content_studio_users WHERE role='admin' AND is_active=true
         )
         RETURNING id, login_normalized AS login, display_name AS "displayName", role
       )
       SELECT id::text, login, "displayName", role FROM inserted`,
      [login, displayName, input.passwordHash],
    );
    if (!result.rows[0]) throw new Error("An active administrator already exists; bootstrap refused.");
    return result.rows[0];
  }

  async createUser(input: {
    login: string;
    displayName: string;
    passwordHash: string;
    role: EmployeeRole;
  }): Promise<AuthenticatedEmployee> {
    const login = normalizeEmployeeLogin(input.login);
    const displayName = input.displayName.trim();
    if (!displayName || displayName.length > 120) throw new Error("displayName must contain 1–120 characters.");
    if (!["admin", "reviewer", "reader"].includes(input.role)) throw new Error("Invalid employee role.");
    if (!/^scrypt\$16384\$8\$1\$[A-Za-z0-9_-]{20,30}\$[A-Za-z0-9_-]{80,100}$/.test(input.passwordHash)) {
      throw new Error("passwordHash must use the supported scrypt password format.");
    }
    const result = await this.db.query(
      `INSERT INTO content_studio_users(login_normalized, display_name, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id::text, login_normalized AS login, display_name AS "displayName", role`,
      [login, displayName, input.passwordHash, input.role],
    );
    return result.rows[0] as AuthenticatedEmployee;
  }

  async deactivateUser(userId: string): Promise<boolean> {
    const result = await this.db.query(
      `WITH admin_lock AS MATERIALIZED (
         SELECT pg_advisory_xact_lock(761829343)
       ), target AS MATERIALIZED (
         SELECT id, role FROM content_studio_users WHERE id=$1::uuid
       ), deactivated AS (
         UPDATE content_studio_users u
         SET is_active=false, updated_at=now()
         FROM target, admin_lock
         WHERE u.id=target.id AND u.is_active=true
           AND (target.role <> 'admin' OR EXISTS (
             SELECT 1 FROM content_studio_users other
             WHERE other.role='admin' AND other.is_active=true AND other.id<>target.id
           ))
         RETURNING u.id
       ), revoked AS (
         UPDATE content_studio_sessions s
         SET revoked_at=now()
         FROM deactivated d
         WHERE s.user_id=d.id AND s.revoked_at IS NULL
         RETURNING s.id
       )
       SELECT id::text FROM deactivated`,
      [userId],
    );
    return result.rows.length > 0;
  }

  async listUsers(): Promise<Array<AuthenticatedEmployee & { isActive: boolean }>> {
    const result = await this.db.query(
      `SELECT id::text, login_normalized AS login, display_name AS "displayName",
              role, is_active AS "isActive"
       FROM content_studio_users ORDER BY created_at, login_normalized`,
    );
    return result.rows as Array<AuthenticatedEmployee & { isActive: boolean }>;
  }

  async findActiveUserByLogin(loginInput: string): Promise<EmployeeAccount | undefined> {
    const login = normalizeEmployeeLogin(loginInput);
    const result = await this.db.query(
      `SELECT id::text, login_normalized AS login, display_name AS "displayName",
              password_hash AS "passwordHash", role, is_active AS "isActive"
       FROM content_studio_users
       WHERE login_normalized=$1 AND is_active=true`,
      [login],
    );
    return result.rows[0] as EmployeeAccount | undefined;
  }

  async createSession(input: {
    userId: string;
    tokenHash: string;
    csrfTokenHash: string;
    expiresAt: string;
  }): Promise<string> {
    if (!/^[0-9a-f]{64}$/.test(input.tokenHash) || !/^[0-9a-f]{64}$/.test(input.csrfTokenHash)) {
      throw new Error("Session and CSRF tokens must be SHA-256 hashes.");
    }
    const result = await this.db.query(
      `INSERT INTO content_studio_sessions(user_id, token_hash, csrf_token_hash, expires_at)
       SELECT id, $2, $3, $4::timestamptz
       FROM content_studio_users
       WHERE id=$1::uuid AND is_active=true
       RETURNING id::text`,
      [input.userId, input.tokenHash, input.csrfTokenHash, input.expiresAt],
    );
    if (!result.rows[0]) throw new Error("Active employee was not found; session was not created.");
    return result.rows[0].id;
  }

  async resolveSession(tokenHash: string): Promise<EmployeeSession | undefined> {
    if (!/^[0-9a-f]{64}$/.test(tokenHash)) return undefined;
    const result = await this.db.query(
      `UPDATE content_studio_sessions s
       SET last_seen_at=now()
       FROM content_studio_users u
       WHERE s.user_id=u.id AND s.token_hash=$1
         AND s.revoked_at IS NULL AND s.expires_at>now() AND u.is_active=true
       RETURNING s.id::text AS "sessionId", s.csrf_token_hash AS "csrfTokenHash",
         s.expires_at AS "expiresAt", u.id::text AS "userId",
         u.login_normalized AS login, u.display_name AS "displayName", u.role`,
      [tokenHash],
    );
    const row = result.rows[0];
    if (!row) return undefined;
    return {
      sessionId: String(row.sessionId),
      csrfTokenHash: String(row.csrfTokenHash),
      expiresAt: new Date(row.expiresAt).toISOString(),
      user: {
        id: String(row.userId),
        login: String(row.login),
        displayName: String(row.displayName),
        role: row.role as EmployeeRole,
      },
    };
  }

  async rotateCsrfToken(sessionId: string, csrfTokenHash: string): Promise<void> {
    if (!/^[0-9a-f]{64}$/.test(csrfTokenHash)) throw new Error("CSRF token must be a SHA-256 hash.");
    await this.db.query(
      `UPDATE content_studio_sessions SET csrf_token_hash=$2, last_seen_at=now()
       WHERE id=$1::uuid AND revoked_at IS NULL AND expires_at>now()`,
      [sessionId, csrfTokenHash],
    );
  }

  async revokeSession(tokenHash: string): Promise<boolean> {
    if (!/^[0-9a-f]{64}$/.test(tokenHash)) return false;
    const result = await this.db.query(
      `UPDATE content_studio_sessions SET revoked_at=now()
       WHERE token_hash=$1 AND revoked_at IS NULL RETURNING id`,
      [tokenHash],
    );
    return (result.rowCount ?? result.rows.length) > 0;
  }

  async hasPropertyGrant(userId: string, propertyId: string): Promise<boolean> {
    const result = await this.db.query(
      `SELECT 1 FROM content_studio_property_grants
       WHERE user_id=$1::uuid AND property_id=$2::uuid LIMIT 1`,
      [userId, propertyId],
    );
    return result.rows.length > 0;
  }

  async revokeProperty(input: { userId: string; propertyId: string }): Promise<boolean> {
    const result = await this.db.query(
      `DELETE FROM content_studio_property_grants
       WHERE user_id=$1::uuid AND property_id=$2::uuid RETURNING user_id`,
      [input.userId, input.propertyId],
    );
    return (result.rowCount ?? result.rows.length) > 0;
  }

  async grantProperty(input: { userId: string; propertyId: string; grantedBy: string }): Promise<void> {
    await this.db.query(
      `INSERT INTO content_studio_property_grants(user_id, property_id, granted_by)
       VALUES ($1::uuid, $2::uuid, $3::uuid)
       ON CONFLICT (user_id, property_id) DO NOTHING`,
      [input.userId, input.propertyId, input.grantedBy],
    );
  }
}
