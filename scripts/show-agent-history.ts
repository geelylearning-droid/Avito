import pg from "pg";
const { Pool } = pg;

function required(name:string):string {
  const value=process.env[name]?.trim();
  if(!value) throw new Error(name+" is required");
  return value;
}

async function main() {
  const parsed=Number(process.env.AGENT_HISTORY_LIMIT ?? 20);
  if(!Number.isInteger(parsed) || parsed<1 || parsed>200) throw new Error("AGENT_HISTORY_LIMIT must be an integer from 1 to 200");
  const pool=new Pool({connectionString:required("DATABASE_URL"),max:1,connectionTimeoutMillis:10000});
  try {
    const result=await pool.query(
      "SELECT id,started_at,finished_at,status,summary,error FROM agent_run_history ORDER BY started_at DESC LIMIT $1",
      [parsed],
    );
    console.log(JSON.stringify({
      generatedAt:new Date().toISOString(),
      count:result.rows.length,
      runs:result.rows.map((r)=>({
        id:r.id,
        startedAt:new Date(r.started_at).toISOString(),
        ...(r.finished_at ? {finishedAt:new Date(r.finished_at).toISOString()} : {}),
        status:r.status,
        ...(r.summary ? {summary:r.summary} : {}),
        ...(r.error ? {error:r.error} : {}),
      })),
    },null,2));
  } finally { await pool.end(); }
}

main().catch((error)=>{
  console.error("Agent history failed:",error instanceof Error?error.message:"unknown error");
  process.exitCode=1;
});
