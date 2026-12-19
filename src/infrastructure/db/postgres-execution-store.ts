import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { ActionPlan, ExecutionRecord } from "../../domain/model.js";
import type { Approval } from "../../application/execution/types.js";
import type { ExecutionAuditEvent, ExecutionStore, FinancialLedgerEntry, PendingExecutionSettlement } from "./execution-contracts.js";

function safeLedgerNumber(value:string):number {
  const parsed=Number(value);
  if(!Number.isSafeInteger(parsed)||parsed<0) throw new Error("Invalid persisted execution amount");
  return parsed;
}

function jsonEqual(a: unknown,b: unknown): boolean {
  const normalize=(value:unknown):unknown=>{
    if(Array.isArray(value)) return value.map(normalize);
    if(value&&typeof value==="object") return Object.fromEntries(Object.entries(value as Record<string,unknown>).sort(([x],[y])=>x.localeCompare(y)).map(([k,v])=>[k,normalize(v)]));
    return value;
  };
  return JSON.stringify(normalize(a))===JSON.stringify(normalize(b));
}

export class PostgresExecutionStore implements ExecutionStore {
  constructor(private readonly pool: Pool) {}

  private async dailyFinancialExposure(client: PoolClient, dayStart: string, dayEnd: string, now: string, excludeActionPlanId?: string): Promise<number> {
    const result = await client.query<{ total: string; invalid: boolean }>(
      `WITH plans AS (
         SELECT DISTINCT action_plan_id
         FROM financial_ledger
         WHERE (entry_type='RESERVED' AND occurred_at < $2) OR (entry_type='COMMITTED' AND occurred_at >= $1 AND occurred_at < $2)
       ),
       amounts AS (
         SELECT p.action_plan_id,
           COALESCE(SUM(CASE WHEN l.entry_type='RESERVED' THEN l.amount_kopecks ELSE 0 END),0) AS reserved,
           COALESCE(SUM(CASE WHEN l.entry_type='COMMITTED' THEN l.amount_kopecks ELSE 0 END),0) AS committed,
           COALESCE(SUM(CASE WHEN l.entry_type='REFUNDED' THEN l.amount_kopecks ELSE 0 END),0) AS refunded,
           COALESCE(SUM(CASE WHEN l.entry_type='RELEASED' THEN l.amount_kopecks ELSE 0 END),0) AS released,
           COUNT(*) FILTER (WHERE l.entry_type='RESERVED') AS reserved_count,
           COUNT(*) FILTER (WHERE l.entry_type='COMMITTED') AS committed_count,
           COUNT(*) FILTER (WHERE l.entry_type='RELEASED') AS released_count,
           MIN(l.occurred_at) FILTER (WHERE l.entry_type='RESERVED') AS reserved_at,
           MIN(l.occurred_at) FILTER (WHERE l.entry_type='COMMITTED') AS committed_at,
           MIN(l.occurred_at) FILTER (WHERE l.entry_type='RELEASED') AS released_at,
           MIN(l.occurred_at) FILTER (WHERE l.entry_type='REFUNDED') AS first_refunded_at
         FROM plans p JOIN financial_ledger l ON l.action_plan_id=p.action_plan_id AND l.occurred_at < $2
         GROUP BY p.action_plan_id
       )
       SELECT COALESCE(SUM(CASE
         WHEN refunded > committed THEN NULL
         WHEN reserved_count <> 1 OR committed_count > 1 OR released_count > 1 THEN NULL
         WHEN committed > 0 AND released > 0 THEN NULL
         WHEN committed > 0 AND committed <> reserved THEN NULL
         WHEN released > 0 AND released <> reserved THEN NULL
         WHEN refunded > 0 AND committed = 0 THEN NULL
         WHEN committed_at >= $1 AND committed_at < $2 THEN committed-refunded
         WHEN committed > 0 THEN 0
         WHEN released > 0 THEN 0
         ELSE reserved END),0)::text AS total,
         COALESCE(BOOL_OR(
           refunded > committed OR reserved_count <> 1 OR committed_count > 1 OR released_count > 1 OR
           (committed > 0 AND released > 0) OR (committed > 0 AND committed <> reserved) OR
           (released > 0 AND released <> reserved) OR (refunded > 0 AND committed = 0) OR
           (committed_at IS NOT NULL AND committed_at < reserved_at) OR
           (released_at IS NOT NULL AND released_at < reserved_at) OR
           (first_refunded_at IS NOT NULL AND (committed_at IS NULL OR first_refunded_at < committed_at))
         ),false) AS invalid
       FROM amounts`,
      [dayStart, dayEnd],
    );
    if(result.rows[0]?.invalid) throw new Error("Invalid daily financial ledger state");
    const total=Number(result.rows[0]?.total ?? 0);
    if(!Number.isSafeInteger(total)||total<0) throw new Error("Invalid daily financial exposure");
    const pending=await client.query<{total:string}>(
      `SELECT COALESCE(SUM(ap.max_commitment_kopecks),0)::text AS total
       FROM action_plans ap
       WHERE ap.max_commitment_kopecks>0
         AND ap.created_at < $2 AND ap.expires_at > $3
         AND ($4::uuid IS NULL OR ap.id<>$4::uuid)
         AND NOT EXISTS (SELECT 1 FROM financial_ledger fl WHERE fl.action_plan_id=ap.id)`,
      [dayStart,dayEnd,now,excludeActionPlanId??null],
    );
    const pendingTotal=Number(pending.rows[0]?.total??0);
    const combined=total+pendingTotal;
    if(!Number.isSafeInteger(pendingTotal)||pendingTotal<0||!Number.isSafeInteger(combined)||combined<0) {
      throw new Error("Invalid daily promotion budget reservations");
    }
    return combined;
  }

  async saveActionPlan(p: ActionPlan): Promise<void> {
    if(!p.id.trim()||!p.decisionId.trim()||!p.actionType.trim()) throw new Error("Action plan identity is required");
    if(!p.idempotencyKey?.trim()) throw new Error("Action plan idempotency key is required");
    if(typeof p.requiresApproval!=="boolean") throw new Error("Invalid action plan approval requirement");
    if(p.maxCommitmentKopecks!==undefined&&(!Number.isSafeInteger(p.maxCommitmentKopecks)||p.maxCommitmentKopecks<0)) throw new Error("Invalid action plan financial commitment");
    const createdMs=Date.parse(p.createdAt),expiresMs=Date.parse(p.expiresAt);
    if(!Number.isFinite(createdMs)||!Number.isFinite(expiresMs)||expiresMs<=createdMs) throw new Error("Invalid action plan lifetime");
    if(!p.payloadHash.trim()) throw new Error("Action plan payload hash is required");
    await this.pool.query(
      `INSERT INTO action_plans
       (id,decision_id,action_type,target,payload,payload_hash,preconditions,max_commitment_kopecks,
        idempotency_key,requires_approval,expires_at,created_at)
       VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7::jsonb,$8,$9,$10,$11,$12)
       ON CONFLICT (id) DO NOTHING`,
      [p.id,p.decisionId,p.actionType,JSON.stringify(p.target),JSON.stringify(p.payload),p.payloadHash,
       JSON.stringify(p.preconditions),p.maxCommitmentKopecks??null,p.idempotencyKey,p.requiresApproval,p.expiresAt,p.createdAt],
    );
    const existing = await this.pool.query<{ decision_id:string; action_type:string; target:Record<string,string>; payload:Record<string,unknown>; payload_hash:string; preconditions:Record<string,unknown>; idempotency_key:string|null; max_commitment_kopecks:string|null; requires_approval:boolean; expires_at:string; created_at:string }>(
      "SELECT decision_id,action_type,target,payload,payload_hash,preconditions,idempotency_key,max_commitment_kopecks::text,requires_approval,expires_at,created_at FROM action_plans WHERE id=$1",
      [p.id],
    );
    const row = existing.rows[0];
    if (!row || row.decision_id!==p.decisionId || row.action_type!==p.actionType ||
        !jsonEqual(row.target,p.target) || !jsonEqual(row.payload,p.payload) ||
        row.payload_hash !== p.payloadHash || !jsonEqual(row.preconditions,p.preconditions) ||
        row.idempotency_key !== (p.idempotencyKey??null) ||
        row.max_commitment_kopecks !== (p.maxCommitmentKopecks ?? null)?.toString() ||
        row.requires_approval !== p.requiresApproval ||
        new Date(row.expires_at).toISOString()!==new Date(p.expiresAt).toISOString() ||
        new Date(row.created_at).toISOString()!==new Date(p.createdAt).toISOString()) {
      throw new Error("Action plan identity conflict");
    }
  }

  async saveApproval(a: Approval): Promise<void> {
    if(!a.approvedBy.trim()||!a.payloadHash.trim()) throw new Error("Invalid approval identity");
    if(a.maxCommitmentKopecks!==undefined&&(!Number.isSafeInteger(a.maxCommitmentKopecks)||a.maxCommitmentKopecks<0)) throw new Error("Invalid approval financial commitment");
    const approvedMs=Date.parse(a.approvedAt),expiresMs=Date.parse(a.expiresAt);
    if(!Number.isFinite(approvedMs)||!Number.isFinite(expiresMs)||expiresMs<=approvedMs) throw new Error("Invalid approval lifetime");
    const plan=await this.findActionPlan(a.actionPlanId);
    if(!plan) throw new Error("Approval action plan does not exist");
    const planCreatedMs=Date.parse(plan.createdAt),planExpiresMs=Date.parse(plan.expiresAt);
    if(approvedMs<planCreatedMs||expiresMs>planExpiresMs) throw new Error("Approval lifetime exceeds action plan lifetime");
    if(a.payloadHash!==plan.payloadHash) throw new Error("Approval payload hash does not match action plan");
    if(a.maxCommitmentKopecks!==undefined&&(plan.maxCommitmentKopecks===undefined||a.maxCommitmentKopecks>plan.maxCommitmentKopecks)) throw new Error("Approval commitment exceeds action plan");
    await this.pool.query(
      `INSERT INTO approvals
       (id,action_plan_id,approved_by,approved_at,expires_at,payload_hash,max_commitment_kopecks)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
      [a.id,a.actionPlanId,a.approvedBy,a.approvedAt,a.expiresAt,a.payloadHash,a.maxCommitmentKopecks??null],
    );
    const existing = await this.pool.query<{ action_plan_id:string; approved_by:string; approved_at:string; expires_at:string; payload_hash:string; max_commitment_kopecks:string|null }>(
      "SELECT action_plan_id,approved_by,approved_at,expires_at,payload_hash,max_commitment_kopecks::text FROM approvals WHERE id=$1",
      [a.id],
    );
    const row = existing.rows[0];
    if (!row || row.action_plan_id !== a.actionPlanId || row.approved_by!==a.approvedBy ||
        new Date(row.approved_at).toISOString()!==new Date(a.approvedAt).toISOString() ||
        new Date(row.expires_at).toISOString()!==new Date(a.expiresAt).toISOString() ||
        row.payload_hash !== a.payloadHash ||
        row.max_commitment_kopecks !== (a.maxCommitmentKopecks ?? null)?.toString()) {
      throw new Error("Approval record mismatch");
    }
  }

  async findActionPlan(actionPlanId: string): Promise<ActionPlan | null> {
    if(!actionPlanId.trim()) throw new Error("Action plan identity is required");
    const result = await this.pool.query<{
      id:string; decision_id:string; action_type:string; target:Record<string,string>;
      payload:Record<string,unknown>; payload_hash:string; preconditions:Record<string,unknown>;
      max_commitment_kopecks:string|null; idempotency_key:string|null; requires_approval:boolean;
      expires_at:string; created_at:string;
    }>(
      "SELECT id,decision_id,action_type,target,payload,payload_hash,preconditions,max_commitment_kopecks::text,idempotency_key,requires_approval,expires_at,created_at FROM action_plans WHERE id=$1",
      [actionPlanId],
    );
    const row=result.rows[0];
    if(!row) return null;
    return {
      id:row.id,decisionId:row.decision_id,actionType:row.action_type,target:row.target,payload:row.payload,
      payloadHash:row.payload_hash,preconditions:row.preconditions,
      maxCommitmentKopecks:row.max_commitment_kopecks===null?undefined:(()=>{const value=Number(row.max_commitment_kopecks);if(!Number.isSafeInteger(value)||value<0)throw new Error("Invalid persisted action plan commitment");return value;})(),
      idempotencyKey:row.idempotency_key??undefined,requiresApproval:row.requires_approval,
      expiresAt:row.expires_at,createdAt:row.created_at,
    };
  }

  async findExecutionRecord(actionPlanId: string): Promise<ExecutionRecord | null> {
    if(!actionPlanId.trim()) throw new Error("Execution lookup action plan identity is required");
    const result = await this.pool.query<{
      id: string; result: ExecutionRecord["result"]; started_at: string; completed_at: string | null;
      external_correlation_id: string | null; committed_kopecks: string | null; sanitized_error: string | null; reconciled_at: string | null;
    }>(
      "SELECT id,result,started_at,completed_at,external_correlation_id,committed_kopecks::text,sanitized_error,reconciled_at " +
      "FROM execution_records WHERE action_plan_id=$1 " +
      "ORDER BY COALESCE(completed_at, started_at) DESC, id DESC LIMIT 1",
      [actionPlanId],
    );
    const row = result.rows[0];
    if (!row) return null;
    const startedMs=Date.parse(row.started_at),completedMs=row.completed_at===null?undefined:Date.parse(row.completed_at),reconciledMs=row.reconciled_at===null?undefined:Date.parse(row.reconciled_at);
    if(!Number.isFinite(startedMs)||(completedMs!==undefined&&(!Number.isFinite(completedMs)||completedMs<startedMs))||
       (reconciledMs!==undefined&&(!Number.isFinite(reconciledMs)||reconciledMs<startedMs))||
       (completedMs!==undefined&&reconciledMs!==undefined&&reconciledMs<completedMs)) throw new Error("Persisted execution record has invalid timestamps");
    if(row.result==="IN_PROGRESS"&&(completedMs!==undefined||reconciledMs!==undefined)) throw new Error("Persisted in-progress execution has terminal timestamps");
    if(row.result==="UNCERTAIN"&&(completedMs!==undefined||reconciledMs!==undefined)) throw new Error("Persisted uncertain execution has terminal timestamps");
    if((row.result==="SUCCEEDED"||row.result==="FAILED"||row.result==="CANCELLED")&&completedMs===undefined) throw new Error("Persisted terminal execution has no completion timestamp");
    if(reconciledMs!==undefined&&row.result!=="SUCCEEDED"&&row.result!=="FAILED"&&row.result!=="CANCELLED") throw new Error("Persisted non-terminal execution is marked reconciled");
    return {
      id: row.id, actionPlanId, result: row.result, startedAt: row.started_at,
      completedAt: row.completed_at ?? undefined, externalCorrelationId: row.external_correlation_id ?? undefined,
      committedKopecks: row.committed_kopecks === null ? undefined : safeLedgerNumber(row.committed_kopecks),
      sanitizedError: row.sanitized_error ?? undefined, reconciledAt: row.reconciled_at ?? undefined,
    };
  }
  async listRecoverableExecutions(staleBefore: string, limit = 100): Promise<ExecutionRecord[]> {
    if (!Number.isSafeInteger(limit) || limit <= 0) throw new Error("Recovery limit must be a positive integer");
    const staleMs = Date.parse(staleBefore);
    if (!Number.isFinite(staleMs)) throw new Error("Invalid recovery timestamp");
    const result = await this.pool.query<{
      id:string; action_plan_id:string; result:ExecutionRecord["result"]; started_at:string; completed_at:string|null;
      external_correlation_id:string|null; committed_kopecks:string|null; sanitized_error:string|null; reconciled_at:string|null;
    }>(
      `SELECT id,action_plan_id,result,started_at,completed_at,external_correlation_id,
              committed_kopecks::text,sanitized_error,reconciled_at
       FROM execution_records
       WHERE result IN ('IN_PROGRESS','UNCERTAIN') AND started_at < $1
       ORDER BY started_at ASC,id ASC LIMIT $2`,
      [staleBefore,limit],
    );
    return result.rows.map((row)=>{
      if(!row.id.trim()||!row.action_plan_id.trim()) throw new Error("Persisted recoverable execution has invalid identity");
      const startedMs=Date.parse(row.started_at);
      if(!Number.isFinite(startedMs)||startedMs>=staleMs) throw new Error("Persisted recoverable execution is not stale");
      if(row.completed_at!==null||row.reconciled_at!==null) throw new Error("Persisted recoverable execution has terminal timestamps");
      return {
        id:row.id,actionPlanId:row.action_plan_id,result:row.result,startedAt:row.started_at,
        externalCorrelationId:row.external_correlation_id??undefined,
        committedKopecks:row.committed_kopecks===null?undefined:safeLedgerNumber(row.committed_kopecks),
        sanitizedError:row.sanitized_error??undefined,
      };
    });
  }

  async listPendingExecutionSettlements(limit = 100): Promise<PendingExecutionSettlement[]> {
    if(!Number.isSafeInteger(limit)||limit<=0) throw new Error("Settlement recovery limit must be a positive integer");
    const result=await this.pool.query<{
      id:string;action_plan_id:string;result:ExecutionRecord["result"];started_at:string;completed_at:string|null;
      external_correlation_id:string|null;committed_kopecks:string|null;sanitized_error:string|null;reconciled_at:string|null;
      reservation_count:string;reservation_total:string;terminal_ledger_count:string;execution_count:string;
    }>(
      `SELECT er.id,er.action_plan_id,er.result,er.started_at,er.completed_at,
              er.external_correlation_id,er.committed_kopecks::text,er.sanitized_error,er.reconciled_at,
              COUNT(*) FILTER (WHERE fl.entry_type='RESERVED')::text AS reservation_count,
              COALESCE(SUM(fl.amount_kopecks) FILTER (WHERE fl.entry_type='RESERVED'),0)::text AS reservation_total,
              COUNT(*) FILTER (WHERE fl.entry_type IN ('COMMITTED','RELEASED','REFUNDED'))::text AS terminal_ledger_count,
              (SELECT COUNT(*) FROM execution_records other WHERE other.action_plan_id=er.action_plan_id)::text AS execution_count
       FROM execution_records er
       JOIN financial_ledger fl ON fl.action_plan_id=er.action_plan_id
       WHERE er.result IN ('SUCCEEDED','FAILED','CANCELLED')
         AND EXISTS (SELECT 1 FROM financial_ledger r WHERE r.action_plan_id=er.action_plan_id AND r.entry_type='RESERVED')
         AND NOT EXISTS (SELECT 1 FROM financial_ledger t WHERE t.action_plan_id=er.action_plan_id AND t.entry_type IN ('COMMITTED','RELEASED','REFUNDED'))
       GROUP BY er.id
       ORDER BY er.completed_at ASC,er.id ASC
       LIMIT $1`,
      [limit],
    );
    return result.rows.map(row=>{
      const startedMs=Date.parse(row.started_at),completedMs=row.completed_at===null?NaN:Date.parse(row.completed_at);
      const reservationCount=Number(row.reservation_count),amountKopecks=safeLedgerNumber(row.reservation_total);
      const terminalCount=Number(row.terminal_ledger_count),executionCount=Number(row.execution_count);
      if(!row.id.trim()||!row.action_plan_id.trim()||
         !["SUCCEEDED","FAILED","CANCELLED"].includes(row.result)||
         !Number.isFinite(startedMs)||!Number.isFinite(completedMs)||completedMs<startedMs||
         !Number.isSafeInteger(reservationCount)||reservationCount!==1||amountKopecks<=0||
         !Number.isSafeInteger(terminalCount)||terminalCount!==0||
         !Number.isSafeInteger(executionCount)||executionCount!==1) {
        throw new Error("Invalid pending execution settlement state");
      }
      if(row.reconciled_at!==null&&(!Number.isFinite(Date.parse(row.reconciled_at))||Date.parse(row.reconciled_at)<completedMs)) {
        throw new Error("Invalid pending execution settlement reconciliation timestamp");
      }
      return {
        record:{
          id:row.id,actionPlanId:row.action_plan_id,result:row.result,startedAt:row.started_at,completedAt:row.completed_at!,
          externalCorrelationId:row.external_correlation_id??undefined,
          committedKopecks:row.committed_kopecks===null?undefined:safeLedgerNumber(row.committed_kopecks),
          sanitizedError:row.sanitized_error??undefined,reconciledAt:row.reconciled_at??undefined,
        },
        amountKopecks,
      };
    });
  }

  async activeReservationKopecks(actionPlanId: string): Promise<number> {
    if(!actionPlanId.trim()) throw new Error("Reservation action plan identity is required");
    const result=await this.pool.query<{reserved_count:string;reserved_total:string;terminal_count:string}>(
      `SELECT
         COUNT(*) FILTER (WHERE entry_type='RESERVED')::text AS reserved_count,
         COALESCE(SUM(amount_kopecks) FILTER (WHERE entry_type='RESERVED'),0)::text AS reserved_total,
         COUNT(*) FILTER (WHERE entry_type IN ('COMMITTED','RELEASED','REFUNDED'))::text AS terminal_count
       FROM financial_ledger WHERE action_plan_id=$1`,
      [actionPlanId],
    );
    const row=result.rows[0];
    const count=Number(row?.reserved_count ?? 0);
    const total=Number(row?.reserved_total ?? 0);
    const terminal=Number(row?.terminal_count ?? 0);
    if(!Number.isSafeInteger(count)||count<0||!Number.isSafeInteger(total)||total<0||!Number.isSafeInteger(terminal)||terminal<0) {
      throw new Error("Invalid reservation state");
    }
    if(terminal>0) throw new Error("Recoverable execution has terminal financial state");
    if(count>1) throw new Error("Multiple reservations found for action plan");
    const execution=await this.pool.query<{count:string}>(
      `SELECT COUNT(*)::text AS count FROM execution_records
       WHERE action_plan_id=$1 AND result IN ('IN_PROGRESS','UNCERTAIN')`,
      [actionPlanId],
    );
    const recoverableCount=Number(execution.rows[0]?.count??0);
    if(!Number.isSafeInteger(recoverableCount)||recoverableCount!==1) throw new Error("Active reservation must belong to exactly one recoverable execution");
    if(count===0||total<=0) throw new Error("Recoverable paid execution has no active reservation");
    return total;
  }

  async claimRecovery(executionRecordId: string, claimedAt: string, staleBefore: string): Promise<boolean> {
    if(!executionRecordId.trim()) throw new Error("Recovery execution identity is required");
    const claimedMs=Date.parse(claimedAt),staleMs=Date.parse(staleBefore);
    if(!Number.isFinite(claimedMs)||!Number.isFinite(staleMs)||staleMs>=claimedMs) {
      throw new Error("Invalid recovery claim timestamps");
    }
    const eligible=`EXISTS (
      SELECT 1 FROM execution_records er
      WHERE er.id=$1 AND (
        (er.result IN ('IN_PROGRESS','UNCERTAIN') AND er.started_at < $3)
        OR (
          er.result IN ('SUCCEEDED','FAILED','CANCELLED') AND er.completed_at < $3
          AND EXISTS (SELECT 1 FROM financial_ledger r WHERE r.action_plan_id=er.action_plan_id AND r.entry_type='RESERVED')
          AND NOT EXISTS (SELECT 1 FROM financial_ledger t WHERE t.action_plan_id=er.action_plan_id AND t.entry_type IN ('COMMITTED','RELEASED','REFUNDED'))
        )
      )
    )`;
    const result=await this.pool.query(
      `INSERT INTO execution_recovery_claims(execution_record_id,claimed_at)
       SELECT $1,$2 WHERE ${eligible}
       ON CONFLICT (execution_record_id) DO UPDATE
       SET claimed_at=EXCLUDED.claimed_at
       WHERE execution_recovery_claims.claimed_at < $3 AND ${eligible}
       RETURNING execution_record_id`,
      [executionRecordId,claimedAt,staleBefore],
    );
    return (result.rowCount??0)===1;
  }

  async claimExecution(actionPlanId: string, claimedAt: string, staleBefore?: string): Promise<boolean> {
    if(!actionPlanId.trim()) throw new Error("Execution claim action plan identity is required");
    const claimedMs=Date.parse(claimedAt);
    const staleMs=staleBefore===undefined?undefined:Date.parse(staleBefore);
    if(!Number.isFinite(claimedMs)||(staleMs!==undefined&&(!Number.isFinite(staleMs)||staleMs>=claimedMs))) throw new Error("Invalid execution claim timestamps");
    const result = await this.pool.query(
      `INSERT INTO execution_claims(action_plan_id,claimed_at)
       VALUES ($1,$2)
       ON CONFLICT (action_plan_id) DO UPDATE
       SET claimed_at=EXCLUDED.claimed_at
       WHERE $3::timestamptz IS NOT NULL
         AND execution_claims.claimed_at < $3::timestamptz
         AND NOT EXISTS (
           SELECT 1 FROM execution_records WHERE action_plan_id=EXCLUDED.action_plan_id
         )
       RETURNING action_plan_id`,
      [actionPlanId, claimedAt, staleBefore ?? null],
    );
    return (result.rowCount ?? 0) === 1;
  }

  async saveExecutionRecord(r: ExecutionRecord): Promise<void> {
    const allowedResults: readonly ExecutionRecord["result"][]=["IN_PROGRESS","UNCERTAIN","SUCCEEDED","FAILED","CANCELLED"];
    if(!allowedResults.includes(r.result)) throw new Error("Invalid execution record result");
    if(!r.id.trim()||!r.actionPlanId.trim()) throw new Error("Invalid execution record identity");
    if(r.committedKopecks!==undefined&&(!Number.isSafeInteger(r.committedKopecks)||r.committedKopecks<0)) throw new Error("Invalid execution record commitment");
    const startedMs=Date.parse(r.startedAt);
    const completedMs=r.completedAt===undefined?undefined:Date.parse(r.completedAt);
    const reconciledMs=r.reconciledAt===undefined?undefined:Date.parse(r.reconciledAt);
    if(!Number.isFinite(startedMs)||(completedMs!==undefined&&(!Number.isFinite(completedMs)||completedMs<startedMs))||
       (reconciledMs!==undefined&&(!Number.isFinite(reconciledMs)||reconciledMs<startedMs))||
       (completedMs!==undefined&&reconciledMs!==undefined&&reconciledMs<completedMs)) throw new Error("Invalid execution record timestamps");
    if(r.result==="IN_PROGRESS"&&(completedMs!==undefined||reconciledMs!==undefined)) throw new Error("In-progress execution cannot be completed or reconciled");
    if(r.result==="UNCERTAIN"&&(completedMs!==undefined||reconciledMs!==undefined)) throw new Error("Uncertain execution cannot already be completed or reconciled");
    if((r.result==="SUCCEEDED"||r.result==="FAILED"||r.result==="CANCELLED")&&completedMs===undefined) throw new Error("Terminal execution requires completion timestamp");
    if(reconciledMs!==undefined&&r.result!=="SUCCEEDED"&&r.result!=="FAILED"&&r.result!=="CANCELLED") throw new Error("Only terminal execution may be reconciled");
    const result = await this.pool.query(
      `INSERT INTO execution_records
       (id,action_plan_id,result,started_at,completed_at,external_correlation_id,committed_kopecks,sanitized_error,reconciled_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO UPDATE SET result=EXCLUDED.result, completed_at=EXCLUDED.completed_at,
       external_correlation_id=EXCLUDED.external_correlation_id, committed_kopecks=EXCLUDED.committed_kopecks,
       sanitized_error=EXCLUDED.sanitized_error, reconciled_at=EXCLUDED.reconciled_at
       WHERE execution_records.action_plan_id=EXCLUDED.action_plan_id
         AND execution_records.started_at=EXCLUDED.started_at
         AND (
           (execution_records.result='IN_PROGRESS' AND EXCLUDED.result IN ('IN_PROGRESS','UNCERTAIN','SUCCEEDED','FAILED','CANCELLED'))
           OR (execution_records.result='UNCERTAIN' AND EXCLUDED.result IN ('UNCERTAIN','SUCCEEDED','FAILED','CANCELLED'))
           OR (
             execution_records.result=EXCLUDED.result
             AND execution_records.completed_at IS NOT DISTINCT FROM EXCLUDED.completed_at
             AND execution_records.external_correlation_id IS NOT DISTINCT FROM EXCLUDED.external_correlation_id
             AND execution_records.committed_kopecks IS NOT DISTINCT FROM EXCLUDED.committed_kopecks
             AND execution_records.sanitized_error IS NOT DISTINCT FROM EXCLUDED.sanitized_error
             AND execution_records.reconciled_at IS NOT DISTINCT FROM EXCLUDED.reconciled_at
           )
         )`,
      [r.id,r.actionPlanId,r.result,r.startedAt,r.completedAt??null,r.externalCorrelationId??null,
       r.committedKopecks??null,r.sanitizedError??null,r.reconciledAt??null],
    );
    if ((result.rowCount ?? 0) !== 1) throw new Error("Execution record transition rejected");
  }

  async appendFinancialEntry(e: FinancialLedgerEntry): Promise<void> {
    if (e.entryType !== "REFUNDED") throw new Error("Direct financial ledger writes are restricted to refunds");
    if (!e.executionRecordId) throw new Error("Refund must reference an execution record");
    if (!Number.isSafeInteger(e.amountKopecks) || e.amountKopecks <= 0) throw new Error("Refund amount must be a positive integer");
    if (!Number.isFinite(Date.parse(e.occurredAt))) throw new Error("Refund timestamp must be valid");
    if(!e.id.trim()||!e.actionPlanId.trim()||!e.executionRecordId.trim()) throw new Error("Refund identity is required");

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const lockKey = await client.query<{ key: string }>("SELECT hashtext($1)::text AS key", ["avito-refund:" + e.executionRecordId]);
      await client.query("SELECT pg_advisory_xact_lock($1::bigint)", [lockKey.rows[0]!.key]);
      const planLockKey=await client.query<{key:string}>(
        "SELECT hashtext($1)::text AS key",["avito-action-plan:"+e.actionPlanId],
      );
      await client.query("SELECT pg_advisory_xact_lock($1::bigint)",[planLockKey.rows[0]!.key]);
      const result = await client.query(
        `INSERT INTO financial_ledger
         (id,action_plan_id,execution_record_id,entry_type,amount_kopecks,occurred_at,note)
         SELECT $1,$2,$3,'REFUNDED',$4,$5,$6
         WHERE EXISTS (
           SELECT 1 FROM execution_records
           WHERE id=$3 AND action_plan_id=$2 AND result='SUCCEEDED'
             AND completed_at IS NOT NULL AND completed_at <= $5
         )
         AND (
           SELECT COUNT(*) FROM financial_ledger
           WHERE action_plan_id=$2 AND execution_record_id=$3 AND entry_type='RESERVED'
         ) = 1
         AND (
           SELECT COUNT(*) FROM financial_ledger
           WHERE action_plan_id=$2 AND execution_record_id=$3 AND entry_type='COMMITTED'
         ) = 1
         AND NOT EXISTS (
           SELECT 1 FROM financial_ledger
           WHERE action_plan_id=$2 AND execution_record_id=$3 AND entry_type='RELEASED'
         )
         AND EXISTS (
           SELECT 1 FROM financial_ledger r
           JOIN financial_ledger c ON c.action_plan_id=r.action_plan_id AND c.execution_record_id=r.execution_record_id
             AND c.entry_type='COMMITTED'
           WHERE r.action_plan_id=$2 AND r.execution_record_id=$3 AND r.entry_type='RESERVED'
             AND r.amount_kopecks=c.amount_kopecks AND c.occurred_at>=r.occurred_at AND c.occurred_at <= $5
         )
         AND $4 <= COALESCE((
           SELECT SUM(CASE WHEN entry_type='COMMITTED' THEN amount_kopecks WHEN entry_type='REFUNDED' THEN -amount_kopecks ELSE 0 END)
           FROM financial_ledger WHERE action_plan_id=$2 AND execution_record_id=$3
             AND occurred_at <= $5
         ),0)
         AND $4 <= COALESCE((
           SELECT SUM(CASE WHEN entry_type='COMMITTED' THEN amount_kopecks WHEN entry_type='REFUNDED' THEN -amount_kopecks ELSE 0 END)
           FROM financial_ledger WHERE action_plan_id=$2 AND execution_record_id=$3
         ),0)
         ON CONFLICT (id) DO NOTHING RETURNING id`,
        [e.id,e.actionPlanId,e.executionRecordId,e.amountKopecks,e.occurredAt,e.note??null],
      );
      if ((result.rowCount ?? 0) !== 1) {
        const existing=await client.query<{action_plan_id:string;execution_record_id:string|null;entry_type:string;amount_kopecks:string;occurred_at:string;note:string|null}>(
          `SELECT action_plan_id,execution_record_id,entry_type,amount_kopecks::text,occurred_at::text,note
           FROM financial_ledger WHERE id=$1`,[e.id],
        );
        const row=existing.rows[0];
        if(!row||row.action_plan_id!==e.actionPlanId||row.execution_record_id!==e.executionRecordId||
           row.entry_type!=="REFUNDED"||safeLedgerNumber(row.amount_kopecks)!==e.amountKopecks||
           Date.parse(row.occurred_at)!==Date.parse(e.occurredAt)||(row.note??null)!==(e.note??null)) {
          throw new Error("Refund rejected by financial ledger invariants");
        }
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async appendAuditEvent(e: ExecutionAuditEvent): Promise<void> {
    if(!e.id.trim()) throw new Error("Audit event identity is required");
    if(e.actionPlanId!==undefined&&!e.actionPlanId.trim()) throw new Error("Audit action plan identity is invalid");
    if(!e.eventType.trim()||!e.actorType.trim()) throw new Error("Audit event metadata is required");
    if(!Number.isFinite(Date.parse(e.occurredAt))) throw new Error("Audit event timestamp must be valid");
    let payload:string;
    try {
      payload=JSON.stringify(e.payload);
    } catch {
      throw new Error("Audit event payload must be JSON serializable");
    }
    if(payload===undefined) throw new Error("Audit event payload must be JSON serializable");
    const result=await this.pool.query(
      `INSERT INTO execution_audit_log(id,action_plan_id,event_type,actor_type,occurred_at,payload)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb) ON CONFLICT (id) DO NOTHING RETURNING id`,
      [e.id,e.actionPlanId??null,e.eventType,e.actorType,e.occurredAt,payload],
    );
    if((result.rowCount??0)!==1) {
      const existing=await this.pool.query<{action_plan_id:string|null;event_type:string;actor_type:string;occurred_at:string;payload:unknown}>(
        `SELECT action_plan_id,event_type,actor_type,occurred_at::text,payload
         FROM execution_audit_log WHERE id=$1`,[e.id],
      );
      const row=existing.rows[0];
      if(!row||row.action_plan_id!==(e.actionPlanId??null)||row.event_type!==e.eventType||row.actor_type!==e.actorType||
         Date.parse(row.occurred_at)!==Date.parse(e.occurredAt)||JSON.stringify(row.payload)!==payload) {
        throw new Error("Audit event record mismatch");
      }
    }
  }


  async listAuditEvents(eventTypes: readonly string[], limit = 100): Promise<ExecutionAuditEvent[]> {
    if (eventTypes.length === 0 || eventTypes.some((value) => !value.trim())) {
      throw new Error("At least one audit event type is required");
    }
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000) {
      throw new Error("Audit event limit must be between 1 and 1000");
    }
    const result = await this.pool.query<{
      id: string;
      action_plan_id: string | null;
      event_type: string;
      actor_type: ExecutionAuditEvent["actorType"];
      occurred_at: string;
      payload: Record<string, unknown>;
    }>(
      `SELECT id, action_plan_id, event_type, actor_type, occurred_at::text, payload
       FROM execution_audit_log
       WHERE event_type = ANY($1::text[])
       ORDER BY occurred_at DESC, id DESC
       LIMIT $2`,
      [eventTypes, limit],
    );
    return result.rows.map((row) => ({
      id: row.id,
      ...(row.action_plan_id ? { actionPlanId: row.action_plan_id } : {}),
      eventType: row.event_type,
      actorType: row.actor_type,
      occurredAt: row.occurred_at,
      payload: row.payload,
    }));
  }

  async reserveBudget(input: {
    actionPlanId: string;
    amountKopecks: number;
    dayKey: string;
    dayEnd: string;
    dailyCapKopecks: number;
    monthKey?: string;
    monthEnd?: string;
    monthlyCapKopecks?: number;
    occurredAt: string;
  }): Promise<{ reserved: boolean; reservedTotalKopecks: number }> {
    if (!Number.isSafeInteger(input.amountKopecks) || input.amountKopecks <= 0) throw new Error("Reservation amount must be a positive integer");
    if (!Number.isSafeInteger(input.dailyCapKopecks) || input.dailyCapKopecks < 0) throw new Error("Daily cap must be a non-negative integer");
    const hasMonthly=[input.monthKey,input.monthEnd,input.monthlyCapKopecks].some(value=>value!==undefined);
    if(hasMonthly&&(!input.monthKey||!input.monthEnd||!Number.isSafeInteger(input.monthlyCapKopecks)||input.monthlyCapKopecks!<0)) {
      throw new Error("Monthly budget reservation requires valid month bounds and a non-negative cap");
    }
    if(!input.actionPlanId.trim()) throw new Error("Reservation action plan identity is required");
    const occurredAtMs = Date.parse(input.occurredAt);
    const dayStartMs = Date.parse(input.dayKey);
    const dayEndMs = Date.parse(input.dayEnd);
    if (!Number.isFinite(occurredAtMs) || !Number.isFinite(dayStartMs) || !Number.isFinite(dayEndMs) ||
        dayStartMs >= dayEndMs || occurredAtMs < dayStartMs || occurredAtMs >= dayEndMs) {
      throw new Error("Reservation timestamp is outside the requested budget day");
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const lockKey = await client.query<{ key: string }>(
        "SELECT hashtext($1)::text AS key",
        ["avito-budget:" + input.dayKey],
      );
      await client.query("SELECT pg_advisory_xact_lock($1::bigint)", [lockKey.rows[0]!.key]);
      if(input.monthKey&&input.monthEnd&&input.monthlyCapKopecks!==undefined) {
        const monthLockKey=await client.query<{key:string}>(
          "SELECT hashtext($1)::text AS key",["avito-budget-month:"+input.monthKey],
        );
        await client.query("SELECT pg_advisory_xact_lock($1::bigint)",[monthLockKey.rows[0]!.key]);
        const monthStartMs=Date.parse(input.monthKey),monthEndMs=Date.parse(input.monthEnd);
        if(!Number.isFinite(monthStartMs)||!Number.isFinite(monthEndMs)||monthStartMs>=monthEndMs||
           occurredAtMs<monthStartMs||occurredAtMs>=monthEndMs) throw new Error("Reservation timestamp is outside the requested budget month");
      }
      const planLockKey=await client.query<{key:string}>(
        "SELECT hashtext($1)::text AS key",["avito-action-plan:"+input.actionPlanId],
      );
      await client.query("SELECT pg_advisory_xact_lock($1::bigint)",[planLockKey.rows[0]!.key]);

      // A single action plan is single-use. Once it has reached a terminal
      // financial state, it must not acquire another reservation.
      const terminal = await client.query(
        `SELECT 1
         FROM financial_ledger
         WHERE action_plan_id=$1
           AND entry_type IN ('COMMITTED','RELEASED','REFUNDED')
         LIMIT 1`,
        [input.actionPlanId],
      );
      if (terminal.rowCount) {
        const topology=await client.query<{reserved_count:string;committed_count:string;released_count:string;refunded_count:string;reserved:string;committed:string;released:string;refunded:string}>(
          `SELECT
             COUNT(*) FILTER (WHERE entry_type='RESERVED')::text AS reserved_count,
             COUNT(*) FILTER (WHERE entry_type='COMMITTED')::text AS committed_count,
             COUNT(*) FILTER (WHERE entry_type='RELEASED')::text AS released_count,
             COUNT(*) FILTER (WHERE entry_type='REFUNDED')::text AS refunded_count,
             COALESCE(SUM(amount_kopecks) FILTER (WHERE entry_type='RESERVED'),0)::text AS reserved,
             COALESCE(SUM(amount_kopecks) FILTER (WHERE entry_type='COMMITTED'),0)::text AS committed,
             COALESCE(SUM(amount_kopecks) FILTER (WHERE entry_type='RELEASED'),0)::text AS released,
             COALESCE(SUM(amount_kopecks) FILTER (WHERE entry_type='REFUNDED'),0)::text AS refunded
           FROM financial_ledger WHERE action_plan_id=$1`,[input.actionPlanId],
        );
        const row=topology.rows[0];
        const counts=[row?.reserved_count,row?.committed_count,row?.released_count,row?.refunded_count].map((v)=>Number(v??0));
        const amounts=[row?.reserved,row?.committed,row?.released,row?.refunded].map((v)=>Number(v??0));
        if(counts.some((v)=>!Number.isSafeInteger(v)||v<0)||amounts.some((v)=>!Number.isSafeInteger(v)||v<0)||
           counts[0]!==1||(counts[1]??0)+(counts[2]??0)!==1||((counts[3]??0)>0&&counts[1]!==1)||
           (counts[1]===1&&amounts[1]!==amounts[0])||(counts[2]===1&&amounts[2]!==amounts[0])||
           (amounts[3]??0)>(amounts[1]??0)) throw new Error("Invalid terminal financial ledger topology");
        const current = await this.dailyFinancialExposure(client, input.dayKey, input.dayEnd, input.occurredAt, input.actionPlanId);
        await client.query("COMMIT");
        return { reserved: false, reservedTotalKopecks: current };
      }

      // An active reservation is idempotent for the same action plan.
      const active = await client.query<{ total: string; reserved_count: string; reserved_at: string|null }>(
        `SELECT COALESCE(SUM(amount_kopecks) FILTER (WHERE entry_type='RESERVED'),0)::text AS total,
                COUNT(*) FILTER (WHERE entry_type='RESERVED')::text AS reserved_count,
                MIN(occurred_at) FILTER (WHERE entry_type='RESERVED')::text AS reserved_at
         FROM financial_ledger
         WHERE action_plan_id=$1`,
        [input.actionPlanId],
      );
      const activeTotal=Number(active.rows[0]?.total ?? 0);
      const reservedCount=Number(active.rows[0]?.reserved_count ?? 0);
      const reservedAt=active.rows[0]?.reserved_at;
      if(reservedCount===1) {
        const reservedAtMs=Date.parse(reservedAt??"");
        if(!Number.isFinite(reservedAtMs)||reservedAtMs<dayStartMs||reservedAtMs>=dayEndMs) throw new Error("Existing reservation belongs to a different budget day");
      }
      if(!Number.isSafeInteger(activeTotal)||activeTotal<0||!Number.isSafeInteger(reservedCount)||reservedCount<0) throw new Error("Invalid active reservation state");
      if(reservedCount>1) throw new Error("Multiple reservations found for action plan");
      if (activeTotal > 0) {
        if(activeTotal!==input.amountKopecks) throw new Error("Existing reservation amount mismatch");
        const current = await this.dailyFinancialExposure(client, input.dayKey, input.dayEnd, input.occurredAt, input.actionPlanId);
        await client.query("COMMIT");
        return { reserved: true, reservedTotalKopecks: current };
      }

      const current = await this.dailyFinancialExposure(client, input.dayKey, input.dayEnd, input.occurredAt, input.actionPlanId);
      const monthlyCurrent=input.monthKey&&input.monthEnd
        ? await this.dailyFinancialExposure(client,input.monthKey,input.monthEnd,input.occurredAt,input.actionPlanId)
        : 0;
      if (current + input.amountKopecks > input.dailyCapKopecks ||
          (input.monthlyCapKopecks!==undefined&&monthlyCurrent+input.amountKopecks>input.monthlyCapKopecks)) {
        await client.query("ROLLBACK");
        return { reserved: false, reservedTotalKopecks: current };
      }

      await client.query(
        `INSERT INTO financial_ledger
         (id,action_plan_id,entry_type,amount_kopecks,occurred_at,note)
         VALUES ($1,$2,'RESERVED',$3,$4,'atomic budget reservation')`,
        [randomUUID(),input.actionPlanId,input.amountKopecks,input.occurredAt],
      );
      await client.query("COMMIT");
      return { reserved: true, reservedTotalKopecks: current + input.amountKopecks };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async settleReservation(input: {
    actionPlanId: string;
    executionRecordId: string;
    amountKopecks: number;
    result: "SUCCEEDED" | "FAILED" | "UNCERTAIN" | "CANCELLED";
    occurredAt: string;
  }): Promise<"COMMITTED" | "RELEASED" | "HELD"> {
    if (!Number.isSafeInteger(input.amountKopecks) || input.amountKopecks <= 0) throw new Error("Settlement amount must be a positive integer");
    if(!input.actionPlanId.trim()||!input.executionRecordId.trim()) throw new Error("Settlement identity is required");
    if(!Number.isFinite(Date.parse(input.occurredAt))) throw new Error("Settlement timestamp must be valid");

    if (input.result === "UNCERTAIN") {
      const activeAmount=await this.activeReservationKopecks(input.actionPlanId);
      if(activeAmount!==input.amountKopecks) throw new Error("Held reservation amount does not match active reservation");
      await this.appendAuditEvent({
        id: randomUUID(),
        actionPlanId: input.actionPlanId,
        eventType: "FINANCIAL_RESERVATION_HELD",
        actorType: "SYSTEM",
        occurredAt: input.occurredAt,
        payload: { executionRecordId: input.executionRecordId, reason: "remote_state_uncertain" },
      });
      return "HELD";
    }

    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const lockKey = await client.query<{ key: string }>(
        "SELECT hashtext($1)::text AS key",
        ["avito-action-plan:" + input.actionPlanId],
      );
      await client.query("SELECT pg_advisory_xact_lock($1::bigint)", [lockKey.rows[0]!.key]);

      const state = await client.query<{ entry_type: string; amount_kopecks: string; occurred_at:string; execution_record_id:string|null }>(
        `SELECT entry_type, amount_kopecks::text, occurred_at::text, execution_record_id
         FROM financial_ledger
         WHERE action_plan_id=$1
         ORDER BY occurred_at DESC, id DESC`,
        [input.actionPlanId],
      );

      if (state.rowCount === 0) throw new Error("Cannot settle action plan without reservation");

      const values=(type:string)=>state.rows.filter((r)=>r.entry_type===type).map((r)=>safeLedgerNumber(r.amount_kopecks));
      const reservedValues=values("RESERVED"),committedValues=values("COMMITTED"),releasedValues=values("RELEASED"),refundedValues=values("REFUNDED");
      if(reservedValues.length>1||committedValues.length>1||releasedValues.length>1) throw new Error("Duplicate terminal financial ledger entries");
      const reservedAmount=reservedValues[0] ?? 0;
      const committedAmount=committedValues[0];
      const releasedAmount=releasedValues[0];
      const refundedAmount=refundedValues.reduce((sum,value)=>{const next=sum+value;if(!Number.isSafeInteger(next)) throw new Error("Invalid refunded financial ledger total");return next;},0);
      if(refundedAmount>0&&committedAmount===undefined) throw new Error("Refund exists without committed reservation");
      if(committedAmount!==undefined&&refundedAmount>committedAmount) throw new Error("Refund exceeds committed reservation");
      const committedRow=state.rows.find((r)=>r.entry_type==="COMMITTED");
      const releasedRow=state.rows.find((r)=>r.entry_type==="RELEASED");
      const committedMs=committedRow?Date.parse(committedRow.occurred_at):undefined;
      const releasedMs=releasedRow?Date.parse(releasedRow.occurred_at):undefined;
      const refundTimes=state.rows.filter((r)=>r.entry_type==="REFUNDED").map((r)=>Date.parse(r.occurred_at));
      if(committedMs!==undefined&&(!Number.isFinite(committedMs)||refundTimes.some((t)=>!Number.isFinite(t)||t<committedMs))) throw new Error("Refund cannot predate commitment");
      if(releasedMs!==undefined&&!Number.isFinite(releasedMs)) throw new Error("Invalid release timestamp");
      if(releasedAmount!==undefined&&refundedAmount>0) throw new Error("Released reservation cannot have refunds");
      const reservationRow=state.rows.find((r)=>r.entry_type==="RESERVED");
      if(state.rows.some((r)=>r.entry_type!=="RESERVED"&&r.execution_record_id!==input.executionRecordId)) {
        throw new Error("Financial settlement execution identity mismatch");
      }
      const reservationMs=reservationRow?Date.parse(reservationRow.occurred_at):NaN;
      const settlementMs=Date.parse(input.occurredAt);
      if(!Number.isFinite(reservationMs)||settlementMs<reservationMs) throw new Error("Settlement cannot predate reservation");
      if(committedMs!==undefined&&committedMs<reservationMs) throw new Error("Commitment cannot predate reservation");
      if(releasedMs!==undefined&&releasedMs<reservationMs) throw new Error("Release cannot predate reservation");

      if (committedAmount!==undefined) {
        if(releasedAmount!==undefined||reservedAmount===0||committedAmount!==reservedAmount) throw new Error("Invalid committed financial ledger state");
        if (input.result !== "SUCCEEDED") throw new Error("Committed reservation cannot be resolved as non-success");
        if(input.amountKopecks!==reservedAmount) throw new Error("Settlement amount does not match committed reservation");
        await client.query("COMMIT");
        return "COMMITTED";
      }
      if (releasedAmount!==undefined) {
        if(reservedAmount===0||releasedAmount!==reservedAmount) throw new Error("Invalid released financial ledger state");
        if (input.result === "SUCCEEDED") throw new Error("Released reservation cannot be resolved as success");
        if(input.amountKopecks!==reservedAmount) throw new Error("Settlement amount does not match released reservation");
        await client.query("COMMIT");
        return "RELEASED";
      }
      if (reservedAmount === 0) throw new Error("Cannot settle action plan without reservation");
      if (reservedAmount !== input.amountKopecks) {
        throw new Error("Settlement amount does not match the active reservation");
      }

      const execution=await client.query<{result:string;completed_at:string|null}>(
        `SELECT result,completed_at::text FROM execution_records WHERE id=$1 AND action_plan_id=$2`,
        [input.executionRecordId,input.actionPlanId],
      );
      const executionRow=execution.rows[0];
      const executionCompletedMs=executionRow?.completed_at?Date.parse(executionRow.completed_at):NaN;
      const expectedResult=input.result==="SUCCEEDED"?"SUCCEEDED":input.result;
      if(!executionRow||executionRow.result!==expectedResult||!Number.isFinite(executionCompletedMs)||settlementMs<executionCompletedMs) {
        throw new Error("Settlement does not match completed execution state");
      }

      const entryType = input.result === "SUCCEEDED" ? "COMMITTED" : "RELEASED";
      await client.query(
        `INSERT INTO financial_ledger
         (id,action_plan_id,execution_record_id,entry_type,amount_kopecks,occurred_at,note)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          randomUUID(),
          input.actionPlanId,
          input.executionRecordId,
          entryType,
          input.amountKopecks,
          input.occurredAt,
          entryType === "COMMITTED" ? "atomic reservation settlement" : "atomic reservation release",
        ],
      );
      await client.query("COMMIT");
      return entryType;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }


  /**
   * Conservative exposure for the agency-managed promotion budget.
   * Counts financial reservations/commitments and still-live proposed promotion
   * plans that have not entered the financial ledger. This is not total Avito
   * account spend; externally purchased VAS/CPX or manual spend is outside it.
   */
  async promotionBudgetExposureKopecks(from: string, to: string, now: string): Promise<number> {
    const fromMs=Date.parse(from),toMs=Date.parse(to),nowMs=Date.parse(now);
    if(!Number.isFinite(fromMs)||!Number.isFinite(toMs)||!Number.isFinite(nowMs)||fromMs>=toMs) {
      throw new Error("Invalid promotion budget exposure window");
    }
    const result=await this.pool.query<{financial_total:string;pending_total:string;invalid:boolean}>(
      `WITH period_plans AS (
         SELECT DISTINCT action_plan_id
         FROM financial_ledger
         WHERE (entry_type='RESERVED' AND occurred_at < $2)
            OR (entry_type='COMMITTED' AND occurred_at >= $1 AND occurred_at < $2)
       ),
       ledger AS (
         SELECT p.action_plan_id,
           COALESCE(SUM(l.amount_kopecks) FILTER (WHERE l.entry_type='RESERVED'),0) AS reserved,
           COALESCE(SUM(l.amount_kopecks) FILTER (WHERE l.entry_type='COMMITTED'),0) AS committed,
           COALESCE(SUM(l.amount_kopecks) FILTER (WHERE l.entry_type='REFUNDED'),0) AS refunded,
           COALESCE(SUM(l.amount_kopecks) FILTER (WHERE l.entry_type='RELEASED'),0) AS released,
           COUNT(*) FILTER (WHERE l.entry_type='RESERVED') AS reserved_count,
           COUNT(*) FILTER (WHERE l.entry_type='COMMITTED') AS committed_count,
           COUNT(*) FILTER (WHERE l.entry_type='RELEASED') AS released_count,
           MIN(l.occurred_at) FILTER (WHERE l.entry_type='RESERVED') AS reserved_at,
           MIN(l.occurred_at) FILTER (WHERE l.entry_type='COMMITTED') AS committed_at,
           MIN(l.occurred_at) FILTER (WHERE l.entry_type='RELEASED') AS released_at,
           MIN(l.occurred_at) FILTER (WHERE l.entry_type='REFUNDED') AS first_refunded_at
         FROM period_plans p
         JOIN financial_ledger l ON l.action_plan_id=p.action_plan_id AND l.occurred_at < $2
         GROUP BY p.action_plan_id
       ),
       financial AS (
         SELECT
           COALESCE(SUM(CASE
             WHEN committed_at >= $1 AND committed_at < $2 THEN committed-refunded
             WHEN committed_at IS NULL AND released_at IS NULL THEN reserved
             ELSE 0 END),0)::text AS total,
           COALESCE(BOOL_OR(
             reserved_count<>1 OR committed_count>1 OR released_count>1 OR
             (committed>0 AND released>0) OR
             (committed>0 AND committed<>reserved) OR
             (released>0 AND released<>reserved) OR
             (refunded>committed) OR
             (committed_at IS NOT NULL AND committed_at<reserved_at) OR
             (released_at IS NOT NULL AND released_at<reserved_at) OR
             (first_refunded_at IS NOT NULL AND (committed_at IS NULL OR first_refunded_at<committed_at))
           ),false) AS invalid
         FROM ledger
       ),
       pending AS (
         SELECT COALESCE(SUM(ap.max_commitment_kopecks),0)::text AS total
         FROM action_plans ap
         WHERE ap.max_commitment_kopecks>0
           AND ap.created_at < $2 AND ap.expires_at > $3
           AND NOT EXISTS (SELECT 1 FROM financial_ledger fl WHERE fl.action_plan_id=ap.id)
       )
       SELECT financial.total AS financial_total,pending.total AS pending_total,financial.invalid
       FROM financial CROSS JOIN pending`,
      [from,to,now],
    );
    const row=result.rows[0];
    if(row?.invalid) throw new Error("Invalid financial ledger state in promotion budget window");
    const financial=Number(row?.financial_total??0),pending=Number(row?.pending_total??0);
    const total=financial+pending;
    if(!Number.isSafeInteger(financial)||financial<0||!Number.isSafeInteger(pending)||pending<0||
       !Number.isSafeInteger(total)||total<0) throw new Error("Invalid promotion budget exposure total");
    return total;
  }

  async committedTodayKopecks(from: string, to: string): Promise<number> {
    const fromMs=Date.parse(from),toMs=Date.parse(to);
    if(!Number.isFinite(fromMs)||!Number.isFinite(toMs)||fromMs>=toMs) throw new Error("Invalid committed daily window");
    const result = await this.pool.query<{total:string;invalid:boolean}>(
      `WITH committed_plans AS (
         SELECT DISTINCT action_plan_id
         FROM financial_ledger
         WHERE entry_type='COMMITTED' AND occurred_at >= $1 AND occurred_at < $2
       ),
       per_plan AS (
         SELECT p.action_plan_id,
           COALESCE(SUM(l.amount_kopecks) FILTER (WHERE l.entry_type='RESERVED'),0) AS reserved,
           COALESCE(SUM(l.amount_kopecks) FILTER (WHERE l.entry_type='COMMITTED' AND l.occurred_at >= $1 AND l.occurred_at < $2),0) AS committed,
           COALESCE(SUM(l.amount_kopecks) FILTER (WHERE l.entry_type='REFUNDED' AND l.occurred_at < $2),0) AS refunded,
           COALESCE(SUM(l.amount_kopecks) FILTER (WHERE l.entry_type='RELEASED'),0) AS released,
           COUNT(*) FILTER (WHERE l.entry_type='RESERVED') AS reserved_count,
           COUNT(*) FILTER (WHERE l.entry_type='COMMITTED') AS committed_count,
           COUNT(*) FILTER (WHERE l.entry_type='RELEASED') AS released_count,
           MIN(l.occurred_at) FILTER (WHERE l.entry_type='RESERVED') AS reserved_at,
           MIN(l.occurred_at) FILTER (WHERE l.entry_type='COMMITTED') AS committed_at,
           MIN(l.occurred_at) FILTER (WHERE l.entry_type='REFUNDED') AS first_refunded_at
         FROM committed_plans p
         JOIN financial_ledger l ON l.action_plan_id=p.action_plan_id AND l.occurred_at < $2
         GROUP BY p.action_plan_id
       )
       SELECT COALESCE(SUM(committed-refunded),0)::text AS total,
              COALESCE(BOOL_OR(
                refunded>committed OR reserved_count<>1 OR committed_count<>1 OR released_count>0 OR
                committed<>reserved OR released>0 OR committed_at<reserved_at OR
                (first_refunded_at IS NOT NULL AND first_refunded_at<committed_at)
              ),false) AS invalid
       FROM per_plan`,
      [from,to],
    );
    if(result.rows[0]?.invalid) throw new Error("Invalid committed daily ledger state");
    const total=Number(result.rows[0]?.total ?? 0);
    if(!Number.isSafeInteger(total)||total<0) throw new Error("Invalid committed daily total");
    return total;
  }
}
