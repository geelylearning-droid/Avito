import type { Pool } from "pg";

export interface AvitoConversationSyncRun {
  id: string;
  avitoAccountId: number;
  startedAt: string;
}

export interface AvitoConversationSyncStore {
  startRun(input: AvitoConversationSyncRun): Promise<void>;
  finishRun(input: {
    id: string;
    status: "SUCCEEDED" | "FAILED" | "PARTIAL";
    completedAt: string;
    chatsRequested: number;
    chatsReceived: number;
    messagesReceived: number;
    messagesSaved: number;
    errorCode?: string;
  }): Promise<void>;
  acquireLease(input: {
    avitoAccountId: number;
    owner: string;
    now: string;
    expiresAt: string;
  }): Promise<boolean>;
  releaseLease(input: {
    avitoAccountId: number;
    owner: string;
    completedAt: string;
    lastObservedMessageAt?: string;
    errorCode?: string;
  }): Promise<void>;
}

function validAccount(id: number): void {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Avito account ID must be a positive safe integer");
}

export class PostgresAvitoConversationSyncStore implements AvitoConversationSyncStore {
  constructor(private readonly pool: Pick<Pool, "query">) {}

  async startRun(input: AvitoConversationSyncRun): Promise<void> {
    validAccount(input.avitoAccountId);
    if (!input.id.trim() || !Number.isFinite(Date.parse(input.startedAt))) throw new Error("Avito conversation sync run identity and start time are required");
    await this.pool.query(
      `INSERT INTO avito_conversation_sync_runs(id,avito_account_id,status,started_at)
       VALUES($1,$2,'RUNNING',$3)`,
      [input.id,input.avitoAccountId,input.startedAt],
    );
  }

  async finishRun(input: {
    id: string; status: "SUCCEEDED"|"FAILED"|"PARTIAL"; completedAt: string;
    chatsRequested: number; chatsReceived: number; messagesReceived: number; messagesSaved: number; errorCode?: string;
  }): Promise<void> {
    if (!input.id.trim() || !Number.isFinite(Date.parse(input.completedAt))) throw new Error("Avito conversation sync completion identity and timestamp are required");
    for (const [name,value] of Object.entries({
      chatsRequested:input.chatsRequested,chatsReceived:input.chatsReceived,
      messagesReceived:input.messagesReceived,messagesSaved:input.messagesSaved,
    })) if (!Number.isSafeInteger(value) || value < 0) throw new Error(`Avito sync ${name} must be a non-negative integer`);
    const result=await this.pool.query(
      `UPDATE avito_conversation_sync_runs SET status=$2,completed_at=$3,
        chats_requested=$4,chats_received=$5,messages_received=$6,messages_saved=$7,error_code=$8
       WHERE id=$1 AND status='RUNNING'`,
      [input.id,input.status,input.completedAt,input.chatsRequested,input.chatsReceived,
        input.messagesReceived,input.messagesSaved,input.errorCode??null],
    );
    if ((result.rowCount??0)!==1) throw new Error("Avito conversation sync run is missing or already finalized");
  }

  async acquireLease(input: { avitoAccountId:number; owner:string; now:string; expiresAt:string }): Promise<boolean> {
    validAccount(input.avitoAccountId);
    if (!input.owner.trim() || !Number.isFinite(Date.parse(input.now)) ||
      !Number.isFinite(Date.parse(input.expiresAt)) || Date.parse(input.expiresAt)<=Date.parse(input.now)) {
      throw new Error("Avito conversation sync lease parameters are invalid");
    }
    const result=await this.pool.query(
      `INSERT INTO avito_conversation_sync_state(avito_account_id,lease_owner,lease_expires_at,updated_at)
       VALUES($1,$2,$3,$4)
       ON CONFLICT (avito_account_id) DO UPDATE SET
         lease_owner=EXCLUDED.lease_owner,lease_expires_at=EXCLUDED.lease_expires_at,updated_at=EXCLUDED.updated_at
       WHERE avito_conversation_sync_state.lease_expires_at IS NULL
          OR avito_conversation_sync_state.lease_expires_at <= $4
          OR avito_conversation_sync_state.lease_owner=$2
       RETURNING avito_account_id`,
      [input.avitoAccountId,input.owner,input.expiresAt,input.now],
    );
    return (result.rowCount??0)===1;
  }

  async releaseLease(input: {
    avitoAccountId:number; owner:string; completedAt:string;
    lastObservedMessageAt?:string; errorCode?:string;
  }): Promise<void> {
    validAccount(input.avitoAccountId);
    if (!input.owner.trim() || !Number.isFinite(Date.parse(input.completedAt))) throw new Error("Avito conversation sync lease release is invalid");
    const result=await this.pool.query(
      `UPDATE avito_conversation_sync_state SET
        lease_owner=NULL,lease_expires_at=NULL,updated_at=$3,
        last_successful_sync_at=CASE WHEN $4::text IS NULL THEN last_successful_sync_at ELSE $3 END,
        last_observed_message_at=CASE WHEN $5::text IS NULL THEN last_observed_message_at ELSE GREATEST(COALESCE(last_observed_message_at,'epoch'::timestamptz),$5::timestamptz) END,
        consecutive_failures=CASE WHEN $4::text IS NULL THEN consecutive_failures+1 ELSE 0 END,
        last_error_code=$6
       WHERE avito_account_id=$1 AND lease_owner=$2`,
      [input.avitoAccountId,input.owner,input.completedAt,
        input.errorCode?null:"success",input.lastObservedMessageAt??null,input.errorCode??null],
    );
    if ((result.rowCount??0)!==1) throw new Error("Avito conversation sync lease is not owned by this worker");
  }
}
