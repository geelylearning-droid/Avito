import type { Pool } from "pg";
import type { ActionPlan, ExecutionRecord } from "../../domain/model.js";
import type { Approval } from "../../application/execution/types.js";
import type { ExecutionAuditEvent, ExecutionStore, FinancialLedgerEntry } from "./execution-contracts.js";

export class PostgresExecutionStore implements ExecutionStore {
  constructor(private readonly pool: Pool) {}

  async saveActionPlan(p: ActionPlan): Promise<void> {
    await this.pool.query(
      `INSERT INTO action_plans
       (id,decision_id,action_type,target,payload,payload_hash,preconditions,max_commitment_kopecks,
        idempotency_key,requires_approval,expires_at,created_at)
       VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7::jsonb,$8,$9,$10,$11,$12)
       ON CONFLICT (id) DO NOTHING`,
      [p.id,p.decisionId,p.actionType,JSON.stringify(p.target),JSON.stringify(p.payload),p.payloadHash,
       JSON.stringify(p.preconditions),p.maxCommitmentKopecks??null,p.idempotencyKey,p.requiresApproval,p.expiresAt,p.createdAt],
    );
  }

  async saveApproval(a: Approval): Promise<void> {
    await this.pool.query(
      `INSERT INTO approvals
       (id,action_plan_id,approved_by,approved_at,expires_at,payload_hash,max_commitment_kopecks)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
      [a.id,a.actionPlanId,a.approvedBy,a.approvedAt,a.expiresAt,a.payloadHash,a.maxCommitmentKopecks??null],
    );
  }

  async saveExecutionRecord(r: ExecutionRecord): Promise<void> {
    await this.pool.query(
      `INSERT INTO execution_records
       (id,action_plan_id,result,started_at,completed_at,external_correlation_id,committed_kopecks,sanitized_error,reconciled_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO UPDATE SET result=EXCLUDED.result, completed_at=EXCLUDED.completed_at,
       external_correlation_id=EXCLUDED.external_correlation_id, committed_kopecks=EXCLUDED.committed_kopecks,
       sanitized_error=EXCLUDED.sanitized_error, reconciled_at=EXCLUDED.reconciled_at`,
      [r.id,r.actionPlanId,r.result,r.startedAt,r.completedAt??null,r.externalCorrelationId??null,
       r.committedKopecks??null,r.sanitizedError??null,r.reconciledAt??null],
    );
  }

  async appendFinancialEntry(e: FinancialLedgerEntry): Promise<void> {
    await this.pool.query(
      `INSERT INTO financial_ledger
       (id,action_plan_id,execution_record_id,entry_type,amount_kopecks,occurred_at,note)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
      [e.id,e.actionPlanId,e.executionRecordId??null,e.entryType,e.amountKopecks,e.occurredAt,e.note??null],
    );
  }

  async appendAuditEvent(e: ExecutionAuditEvent): Promise<void> {
    await this.pool.query(
      `INSERT INTO execution_audit_log(id,action_plan_id,event_type,actor_type,occurred_at,payload)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb) ON CONFLICT (id) DO NOTHING`,
      [e.id,e.actionPlanId??null,e.eventType,e.actorType,e.occurredAt,JSON.stringify(e.payload)],
    );
  }

  async committedTodayKopecks(from: string, to: string): Promise<number> {
    const result = await this.pool.query(
      `SELECT COALESCE(SUM(CASE
         WHEN entry_type='COMMITTED' THEN amount_kopecks
         WHEN entry_type='REFUNDED' THEN -amount_kopecks
         ELSE 0 END),0)::text AS total
       FROM financial_ledger WHERE occurred_at >= $1 AND occurred_at < $2`,
      [from,to],
    );
    return Number(result.rows[0]?.total ?? 0);
  }
}
