import pg from "pg";
import { runBulkMappingWorkerOnce } from "../src/application/bulk-publication/mapping-worker.js";
import { PostgresBulkPublicationMappingWorkerStore } from "../src/infrastructure/db/postgres-bulk-publication-mapping-worker-store.js";

const databaseUrl=process.env.DATABASE_URL?.trim();
const batchId=process.env.BULK_BATCH_ID?.trim();
const employeeId=process.env.BULK_EMPLOYEE_ID?.trim();
if(!databaseUrl)throw new Error("DATABASE_URL is required to run the offline mapping worker.");
if(!batchId||!employeeId)throw new Error("BULK_BATCH_ID and BULK_EMPLOYEE_ID are required.");

const pool=new pg.Pool({connectionString:databaseUrl,max:2});
try{
  await pool.query("SELECT 1");
  const store=new PostgresBulkPublicationMappingWorkerStore(pool);
  const result=await runBulkMappingWorkerOnce(store,{
    batchId,userId:employeeId,
    chunkSize:Number(process.env.BULK_MAPPING_CHUNK_SIZE??"100"),
    maxChunks:Number(process.env.BULK_MAPPING_MAX_CHUNKS??"100"),
  });
  process.stdout.write(JSON.stringify(result)+"\n");
}catch(error){
  process.stderr.write((error instanceof Error?error.message:"Bulk mapping worker failed.")+"\n");
  process.exitCode=1;
}finally{await pool.end();}
