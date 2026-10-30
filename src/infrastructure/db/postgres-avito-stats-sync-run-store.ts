import type { Pool } from "pg";
import type { AvitoStatsSyncRunStore } from "../../application/ingestion/avito-stats-sync-run.js";
export class PostgresAvitoStatsSyncRunStore implements AvitoStatsSyncRunStore{
 constructor(private readonly pool:Pool){}
 async start(input:{id:string;accountId:number;from:string;to:string;startedAt:string}):Promise<void>{
  await this.pool.query(`INSERT INTO avito_stats_sync_runs(id,account_id,requested_from,requested_to,started_at,status) VALUES($1,$2,$3,$4,$5,'RUNNING')`,[input.id,input.accountId,input.from,input.to,input.startedAt]);
 }
 async finish(input:{id:string;status:"SUCCEEDED"|"FAILED";completedAt:string;requested:number;received:number;saved:number;errorMessage?:string}):Promise<void>{
  await this.pool.query(`UPDATE avito_stats_sync_runs SET completed_at=$2,status=$3,requested_count=$4,received_count=$5,saved_count=$6,error_message=$7,error_code=$8 WHERE id=$1`,[input.id,input.completedAt,input.status,input.requested,input.received,input.saved,input.errorMessage??null,input.status==="FAILED"?"SYNC_FAILED":null]);
 }
}