import type { AgentProfile } from "../../application/content/agent-profile.js";
import type { BrokerPersona } from "../../application/content/ai-copywriter.js";
import { mapAgentProfileRow, validateAgentProfile } from "../../application/content/agent-profile.js";

interface QueryResult { rows: Array<Record<string, unknown>> }
interface DbPool { query(sql: string, params?: unknown[]): Promise<QueryResult> }

/** Singleton public agent profile for the current single-operator deployment. */
export class PostgresAgentProfileStore {
  constructor(private readonly db: DbPool) {}

  async get(): Promise<AgentProfile | undefined> {
    const result = await this.db.query(
      "SELECT full_name, role, company_name, responsibility, updated_at FROM content_studio_agent_profile WHERE profile_key='default'",
    );
    const row = result.rows[0];
    return row ? mapAgentProfileRow(row) : undefined;
  }

  async save(value: unknown): Promise<AgentProfile> {
    const profile: BrokerPersona = validateAgentProfile(value);
    const result = await this.db.query(
      `INSERT INTO content_studio_agent_profile
        (profile_key, full_name, role, company_name, responsibility, updated_at)
       VALUES ('default', $1, $2, $3, $4, now())
       ON CONFLICT (profile_key) DO UPDATE SET
         full_name=EXCLUDED.full_name, role=EXCLUDED.role, company_name=EXCLUDED.company_name,
         responsibility=EXCLUDED.responsibility, updated_at=now()
       RETURNING full_name, role, company_name, responsibility, updated_at`,
      [profile.fullName, profile.role, profile.companyName ?? null, profile.responsibility],
    );
    return mapAgentProfileRow(result.rows[0]!);
  }
}
