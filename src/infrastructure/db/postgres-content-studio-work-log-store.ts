export type WorkTaskType =
  | "DATA_INTAKE"
  | "PASSPORT"
  | "COPY_REVIEW"
  | "PHOTO_SELECTION"
  | "PUBLICATION_PREP"
  | "REWORK";

export interface WorkSession {
  id: string;
  operatorId: string;
  propertyId: string;
  taskType: WorkTaskType;
  startedAt: string;
  endedAt?: string;
  durationSeconds: number;
}

interface QueryResult {
  rows: Array<Record<string, unknown>>;
  rowCount?: number | null;
}

interface DbPool {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
}

function mapSession(row: Record<string, unknown>): WorkSession {
  return {
    id: String(row.id),
    operatorId: String(row.operator_id),
    propertyId: String(row.property_id),
    taskType: String(row.task_type) as WorkTaskType,
    startedAt: new Date(String(row.started_at)).toISOString(),
    ...(row.ended_at ? { endedAt: new Date(String(row.ended_at)).toISOString() } : {}),
    durationSeconds: Math.max(0, Number(row.duration_seconds ?? 0)),
  };
}

export class PostgresContentStudioWorkLogStore {
  constructor(private readonly db: DbPool) {}

  async getActive(operatorId: string): Promise<WorkSession | undefined> {
    const result = await this.db.query(
      "SELECT *, FLOOR(EXTRACT(EPOCH FROM (NOW()-started_at)))::int AS duration_seconds " +
      "FROM content_studio_work_sessions WHERE operator_id=$1 AND ended_at IS NULL LIMIT 1",
      [operatorId],
    );
    return result.rows[0] ? mapSession(result.rows[0]) : undefined;
  }

  async start(input: {
    operatorId: string;
    propertyId: string;
    taskType: WorkTaskType;
  }): Promise<WorkSession> {
    const active = await this.getActive(input.operatorId);
    if (active) throw new Error("У сотрудника уже запущен учёт времени. Сначала завершите текущую задачу.");
    const result = await this.db.query(
      "INSERT INTO content_studio_work_sessions(operator_id,property_id,task_type) " +
      "VALUES($1,$2,$3) RETURNING *,0::int AS duration_seconds",
      [input.operatorId,input.propertyId,input.taskType],
    );
    if (!result.rows[0]) throw new Error("Не удалось запустить учёт времени.");
    return mapSession(result.rows[0]);
  }

  async stop(operatorId: string): Promise<WorkSession | undefined> {
    const result = await this.db.query(
      "UPDATE content_studio_work_sessions SET ended_at=GREATEST(NOW(),started_at+INTERVAL '1 millisecond') " +
      "WHERE operator_id=$1 AND ended_at IS NULL " +
      "RETURNING *,FLOOR(EXTRACT(EPOCH FROM (ended_at-started_at)))::int AS duration_seconds",
      [operatorId],
    );
    return result.rows[0] ? mapSession(result.rows[0]) : undefined;
  }

  async listForProperty(propertyId: string): Promise<{
    sessions: WorkSession[];
    totalsByTask: Array<{ taskType: WorkTaskType; durationSeconds: number; sessions: number }>;
    totalDurationSeconds: number;
  }> {
    const [sessionsResult, totalsResult] = await Promise.all([
      this.db.query(
        "SELECT *,FLOOR(EXTRACT(EPOCH FROM (COALESCE(ended_at,NOW())-started_at)))::int AS duration_seconds " +
        "FROM content_studio_work_sessions WHERE property_id=$1 ORDER BY started_at DESC LIMIT 100",
        [propertyId],
      ),
      this.db.query(
        "SELECT task_type,SUM(FLOOR(EXTRACT(EPOCH FROM (COALESCE(ended_at,NOW())-started_at))))::int AS duration_seconds," +
        "COUNT(*)::int AS sessions FROM content_studio_work_sessions WHERE property_id=$1 GROUP BY task_type ORDER BY task_type",
        [propertyId],
      ),
    ]);
    const sessions = sessionsResult.rows.map(mapSession);
    const totalsByTask = totalsResult.rows.map(row => ({
      taskType: String(row.task_type) as WorkTaskType,
      durationSeconds: Math.max(0,Number(row.duration_seconds ?? 0)),
      sessions: Number(row.sessions ?? 0),
    }));
    return {
      sessions,
      totalsByTask,
      totalDurationSeconds: totalsByTask.reduce((sum,item) => sum + item.durationSeconds,0),
    };
  }
}
