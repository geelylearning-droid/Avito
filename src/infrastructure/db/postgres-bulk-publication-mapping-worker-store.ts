import { randomUUID } from "node:crypto";
import type { BulkMappingWorkerStore, ClaimedBulkMappingChunk, BulkMappingChunkResult } from "../../application/bulk-publication/mapping-worker.js";
import type { BulkFieldMappingDefinition } from "../../application/bulk-publication/field-mapping.js";
import type { BulkBatchDb, BulkBatchItemRecord } from "./postgres-bulk-publication-batch-store.js";

function uuid(value:string):boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function json(value:unknown):string {
  const result=JSON.stringify(value);
  if(result===undefined)throw new Error("Mapping result must be JSON serializable.");
  return result;
}
function itemFromRow(row:Record<string,unknown>):BulkBatchItemRecord {
  return {
    id:String(row.id),sequenceNo:Number(row.sequence_no),rowNumber:Number(row.row_number),
    ...(row.source_id==null?{}:{sourceId:String(row.source_id)}),
    contentHash:String(row.content_hash),action:String(row.action) as BulkBatchItemRecord["action"],
    status:String(row.status) as BulkBatchItemRecord["status"],
    values:(row.value_payload??{}) as Record<string,string>,
    issues:Array.isArray(row.issues)?row.issues as BulkBatchItemRecord["issues"]:[],
    attempts:Number(row.attempts??0),
  };
}

/** Durable owner-scoped mapping runs, pinned to the batch's immutable mapping snapshot. */
export class PostgresBulkPublicationMappingWorkerStore implements BulkMappingWorkerStore {
  constructor(private readonly db:BulkBatchDb) {}

  async startMappingRun(input:{batchId:string;userId:string;chunkSize?:number}):Promise<{mappingRunId:string;status:string}> {
    if(!uuid(input.batchId)||!uuid(input.userId))throw new Error("Batch and employee IDs must be UUIDs.");
    const chunkSize=input.chunkSize??250;
    if(!Number.isInteger(chunkSize)||chunkSize<1||chunkSize>250)throw new Error("chunkSize must be between 1 and 250.");
    const client=await this.db.connect();
    try{
      await client.query("BEGIN");
      const batch=await client.query(
        "SELECT id::text,status FROM bulk_publication_batches WHERE id=$1::uuid AND created_by_user_id=$2::uuid FOR UPDATE",
        [input.batchId,input.userId],
      );
      if(!batch.rows[0])throw new Error("Batch not found in the requested employee scope.");
      if(!["IMPORTED","COMPLETED"].includes(String(batch.rows[0].status)))throw new Error("Field mapping requires an imported or intake-completed batch; queued/running batches cannot be mapped.");
      const snapshot=await client.query(
        "SELECT id::text,snapshot_sha256 FROM bulk_publication_batch_mapping_snapshots WHERE batch_id=$1::uuid AND owner_user_id=$2::uuid",
        [input.batchId,input.userId],
      );
      if(!snapshot.rows[0])throw new Error("An immutable mapping snapshot must be attached before applying the mapping.");
      const snapshotId=String(snapshot.rows[0].id),snapshotSha=String(snapshot.rows[0].snapshot_sha256).trim();
      const inserted=await client.query(
        `INSERT INTO bulk_publication_mapping_runs
          (batch_id,owner_user_id,mapping_snapshot_id,snapshot_sha256,chunk_size)
         VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5)
         ON CONFLICT (batch_id) DO NOTHING
         RETURNING id::text,status,mapping_snapshot_id::text,snapshot_sha256`,
        [input.batchId,input.userId,snapshotId,snapshotSha,chunkSize],
      );
      let row=inserted.rows[0];
      if(!row){
        const existing=await client.query(
          "SELECT id::text,status,mapping_snapshot_id::text,snapshot_sha256 FROM bulk_publication_mapping_runs WHERE batch_id=$1::uuid AND owner_user_id=$2::uuid FOR UPDATE",
          [input.batchId,input.userId],
        );
        row=existing.rows[0];
      }
      if(!row||String(row.mapping_snapshot_id)!==snapshotId||String(row.snapshot_sha256).trim()!==snapshotSha)
        throw new Error("A mapping run already exists for a different immutable snapshot; create a new batch.");
      await client.query("COMMIT");
      return {mappingRunId:String(row.id),status:String(row.status)};
    }catch(error){await client.query("ROLLBACK").catch(()=>undefined);throw error;}
    finally{client.release();}
  }

  async claimNextMappingChunk(input:{batchId:string;userId:string;chunkSize?:number;leaseSeconds?:number}):Promise<ClaimedBulkMappingChunk|undefined>{
    if(!uuid(input.batchId)||!uuid(input.userId))throw new Error("Batch and employee IDs must be UUIDs.");
    const leaseSeconds=input.leaseSeconds??300;
    if(!Number.isInteger(leaseSeconds)||leaseSeconds<30||leaseSeconds>900)throw new Error("leaseSeconds must be between 30 and 900.");
    const client=await this.db.connect();
    try{
      await client.query("BEGIN");
      const locked=await client.query(
        `SELECT r.id::text,r.status,r.next_sequence,r.chunk_size,r.lease_token::text,
          (r.lease_expires_at>now()) AS lease_active,r.mapping_snapshot_id::text,r.snapshot_sha256,
          b.status AS batch_status
         FROM bulk_publication_mapping_runs r
         JOIN bulk_publication_batches b ON b.id=r.batch_id
         WHERE r.batch_id=$1::uuid AND r.owner_user_id=$2::uuid FOR UPDATE OF r,b`,
        [input.batchId,input.userId],
      );
      const run=locked.rows[0];
      if(!run)throw new Error("Mapping run not found.");
      if(!["IMPORTED","COMPLETED"].includes(String(run.batch_status)))throw new Error("The batch must remain outside queued/running states until field mapping completes.");
      if(String(run.status)==="COMPLETED"){await client.query("COMMIT");return undefined;}
      if(run.lease_token&&run.lease_active===true){await client.query("COMMIT");return undefined;}
      const requested=input.chunkSize??Number(run.chunk_size);
      if(!Number.isInteger(requested)||requested<1||requested>250)throw new Error("chunkSize must be between 1 and 250.");
      const rows=await client.query(
        `SELECT id::text,sequence_no,row_number,source_id,content_hash,action,status,
          value_payload,issues,attempts
         FROM bulk_publication_batch_items
         WHERE batch_id=$1::uuid AND sequence_no >= $2
         ORDER BY sequence_no LIMIT $3 FOR UPDATE`,
        [input.batchId,Number(run.next_sequence),requested],
      );
      if(!rows.rows.length){
        await client.query(
          "UPDATE bulk_publication_mapping_runs SET status='COMPLETED',lease_token=NULL,lease_expires_at=NULL,claimed_item_ids='{}'::uuid[],completed_at=COALESCE(completed_at,now()),updated_at=now() WHERE id=$1::uuid",
          [String(run.id)],
        );
        await client.query("COMMIT");
        return undefined;
      }
      const snapshot=await client.query(
        `SELECT source_headers,mapping_definition,snapshot_sha256
         FROM bulk_publication_batch_mapping_snapshots
         WHERE id=$1::uuid AND owner_user_id=$2::uuid`,
        [String(run.mapping_snapshot_id),input.userId],
      );
      if(!snapshot.rows[0])throw new Error("Pinned mapping snapshot is unavailable.");
      if(String(snapshot.rows[0].snapshot_sha256).trim()!==String(run.snapshot_sha256).trim())
        throw new Error("Pinned mapping snapshot hash does not match the mapping run.");
      const leaseToken=randomUUID();
      const itemIds=rows.rows.map(row=>String(row.id));
      await client.query(
        `UPDATE bulk_publication_mapping_runs
         SET status='RUNNING',lease_token=$2::uuid,lease_expires_at=now()+($3::int*interval '1 second'),
           claimed_item_ids=$4::uuid[],updated_at=now()
         WHERE id=$1::uuid`,
        [String(run.id),leaseToken,leaseSeconds,itemIds],
      );
      await client.query("COMMIT");
      return {
        batchId:input.batchId,mappingRunId:String(run.id),leaseToken,
        snapshotSha256:String(run.snapshot_sha256).trim(),
        definition:snapshot.rows[0].mapping_definition as BulkFieldMappingDefinition,
        headers:snapshot.rows[0].source_headers as string[],
        items:rows.rows.map(itemFromRow),
      };
    }catch(error){await client.query("ROLLBACK").catch(()=>undefined);throw error;}
    finally{client.release();}
  }

  async completeMappingChunk(input:{batchId:string;userId:string;mappingRunId:string;leaseToken:string;results:readonly BulkMappingChunkResult[]}):Promise<{processedItems:number;blockedItems:number;nextSequence:number;status:string}>{
    if(!uuid(input.batchId)||!uuid(input.userId)||!uuid(input.mappingRunId)||!uuid(input.leaseToken))throw new Error("Mapping completion identifiers must be UUIDs.");
    if(!Array.isArray(input.results)||input.results.length<1||input.results.length>250)throw new Error("A mapping chunk must contain between 1 and 250 results.");
    const resultIds=new Set<string>();
    for(const result of input.results){
      if(!uuid(result.itemId)||resultIds.has(result.itemId))throw new Error("Mapping results must contain unique item IDs.");
      resultIds.add(result.itemId);
      if(!Number.isInteger(result.sequenceNo)||result.sequenceNo<1||result.sequenceNo>9000)throw new Error("Invalid mapping sequence number.");
      if(!["NEEDS_REVIEW","BLOCKED"].includes(result.readiness))throw new Error("Mapping output cannot be READY.");
      if(!/^[0-9a-f]{64}$/.test(result.snapshotSha256))throw new Error("Invalid mapping snapshot hash.");
      json(result.fields);json(result.provenance);json(result.issues);
    }
    const client=await this.db.connect();
    try{
      await client.query("BEGIN");
      const locked=await client.query(
        `SELECT r.id::text,r.snapshot_sha256,r.claimed_item_ids,r.next_sequence,b.status AS batch_status
         FROM bulk_publication_mapping_runs r
         JOIN bulk_publication_batches b ON b.id=r.batch_id
         WHERE r.id=$1::uuid AND r.batch_id=$2::uuid AND r.owner_user_id=$3::uuid
           AND r.status='RUNNING' AND r.lease_token=$4::uuid AND r.lease_expires_at>now()
         FOR UPDATE OF r,b`,
        [input.mappingRunId,input.batchId,input.userId,input.leaseToken],
      );
      const run=locked.rows[0];
      if(!run)throw new Error("Mapping lease is stale, expired or not owned by this employee.");
      if(!["IMPORTED","COMPLETED"].includes(String(run.batch_status)))throw new Error("The batch must remain outside queued/running states until field mapping completes.");
      if(String(run.snapshot_sha256).trim()!==input.results[0]?.snapshotSha256
        ||input.results.some(result=>result.snapshotSha256!==String(run.snapshot_sha256).trim()))
        throw new Error("Mapping results do not match the pinned immutable snapshot.");
      const claimed=(run.claimed_item_ids as string[]).map(String);
      if(claimed.length!==resultIds.size||claimed.some(id=>!resultIds.has(id)))throw new Error("Mapping completion must include every and only item claimed by this lease.");
      const sourceRows=await client.query(
        `SELECT id::text,sequence_no,row_number FROM bulk_publication_batch_items
         WHERE batch_id=$1::uuid AND id=ANY($2::uuid[]) ORDER BY sequence_no FOR UPDATE`,
        [input.batchId,claimed],
      );
      if(sourceRows.rows.length!==input.results.length)throw new Error("One or more claimed source rows no longer exist.");
      const sourceById=new Map(sourceRows.rows.map(row=>[String(row.id),row]));
      let blockedItems=0;
      for(const result of input.results){
        const source=sourceById.get(result.itemId);
        if(!source||Number(source.sequence_no)!==result.sequenceNo||Number(source.row_number)!==result.rowNumber)
          throw new Error("Mapping output row identity does not match its claimed source row.");
        if(result.readiness==="BLOCKED")blockedItems++;
        await client.query(
          `INSERT INTO bulk_publication_batch_item_mappings
            (mapping_run_id,batch_id,item_id,sequence_no,row_number,source_id,mapped_fields,provenance,issues,readiness,snapshot_sha256)
           VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11)
           ON CONFLICT (mapping_run_id,item_id) DO NOTHING`,
          [input.mappingRunId,input.batchId,result.itemId,result.sequenceNo,result.rowNumber,result.sourceId??null,
           json(result.fields),json(result.provenance),json(result.issues),result.readiness,result.snapshotSha256],
        );
        const stored=await client.query(
          "SELECT snapshot_sha256,sequence_no FROM bulk_publication_batch_item_mappings WHERE mapping_run_id=$1::uuid AND item_id=$2::uuid",
          [input.mappingRunId,result.itemId],
        );
        if(!stored.rows[0]||String(stored.rows[0].snapshot_sha256).trim()!==result.snapshotSha256
          ||Number(stored.rows[0].sequence_no)!==result.sequenceNo)throw new Error("An existing mapped row conflicts with this retry.");
      }
      const lastSequence=Math.max(...input.results.map(result=>result.sequenceNo));
      const remaining=await client.query(
        "SELECT COUNT(*)::int AS remaining FROM bulk_publication_batch_items WHERE batch_id=$1::uuid AND sequence_no>$2",
        [input.batchId,lastSequence],
      );
      const isComplete=Number(remaining.rows[0]?.remaining??0)===0;
      const processed=await client.query(
        "SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE readiness='BLOCKED')::int AS blocked FROM bulk_publication_batch_item_mappings WHERE mapping_run_id=$1::uuid",
        [input.mappingRunId],
      );
      const processedItems=Number(processed.rows[0]?.total??0);
      const allBlocked=Number(processed.rows[0]?.blocked??0);
      const nextSequence=isComplete?lastSequence+1:lastSequence+1;
      const status=isComplete?"COMPLETED":"PENDING";
      await client.query(
        `UPDATE bulk_publication_mapping_runs
         SET status=$2,next_sequence=$3,processed_items=$4,blocked_items=$5,
           lease_token=NULL,lease_expires_at=NULL,claimed_item_ids='{}'::uuid[],
           completed_at=CASE WHEN $2='COMPLETED' THEN COALESCE(completed_at,now()) ELSE NULL END,
           updated_at=now()
         WHERE id=$1::uuid`,
        [input.mappingRunId,status,nextSequence,processedItems,allBlocked],
      );
      await client.query(
        `INSERT INTO bulk_publication_batch_events(batch_id,actor_user_id,event_type,payload)
         VALUES ($1::uuid,$2::uuid,'MAPPING_CHUNK_COMPLETED',$3::jsonb)`,
        [input.batchId,input.userId,json({mappingRunId:input.mappingRunId,processedItems,blockedItems,nextSequence,status})],
      );
      await client.query("COMMIT");
      return {processedItems:input.results.length,blockedItems,nextSequence,status};
    }catch(error){await client.query("ROLLBACK").catch(()=>undefined);throw error;}
    finally{client.release();}
  }
}
