import pg from "pg";
const { Pool } = pg;

const REQUIRED_TABLES=[
  "listings","properties","metric_windows","listing_media","content_versions",
  "lead_events","source_records","listing_work_states","agent_run_history",
];

async function main() {
  const checks:{name:string;ok:boolean;detail:string}[]=[];
  const connectionString=process.env.DATABASE_URL?.trim();
  const apiKey=process.env.OPENAI_API_KEY?.trim();
  checks.push({name:"DATABASE_URL",ok:Boolean(connectionString),detail:connectionString?"configured":"missing"});
  checks.push({name:"OPENAI_API_KEY",ok:Boolean(apiKey),detail:apiKey?"configured":"missing"});
  if(!connectionString) {
    checks.push({name:"database_schema",ok:false,detail:"not checked: DATABASE_URL missing"});
    console.log(JSON.stringify({ready:false,checks},null,2));
    process.exitCode=1;
    return;
  }
  const pool=new Pool({connectionString,max:1,connectionTimeoutMillis:10000});
  try {
    await pool.query("SELECT 1");
    checks.push({name:"database_connection",ok:true,detail:"connected"});
    const missing:string[]=[];
    for(const table of REQUIRED_TABLES) {
      const result=await pool.query<{relation:string|null}>("SELECT to_regclass($1)::text AS relation",["public."+table]);
      if(!result.rows[0]?.relation) missing.push(table);
    }
    checks.push({
      name:"required_tables",ok:missing.length===0,
      detail:missing.length?("missing: "+missing.join(", ")):"all required tables exist",
    });
    const migrationTable=await pool.query("SELECT to_regclass('public.schema_migrations')::text AS relation");
    if(!migrationTable.rows[0]?.relation) {
      checks.push({name:"migrations",ok:false,detail:"schema_migrations table missing; run npm run migrate"});
    } else {
      const migrations=await pool.query<{filename:string}>(
        "SELECT filename FROM schema_migrations WHERE filename = ANY($1)",
        [["0011_listing_media.sql","0012_media_semantics.sql","0013_media_analysis_state.sql","0014_media_visual_feedback.sql","0015_agent_run_history.sql"]],
      );
      const applied=new Set(migrations.rows.map(x=>x.filename));
      const expected=["0011_listing_media.sql","0012_media_semantics.sql","0013_media_analysis_state.sql","0014_media_visual_feedback.sql","0015_agent_run_history.sql"];
      const absent=expected.filter(x=>!applied.has(x));
      checks.push({name:"media_and_run_history_migrations",ok:absent.length===0,detail:absent.length?("not recorded: "+absent.join(", ")):"all required migrations recorded"});
    }
  } catch(error) {
    checks.push({name:"database_connection",ok:false,detail:error instanceof Error?error.message:"connection failed"});
  } finally { await pool.end(); }
  checks.push({name:"vision_model",ok:true,detail:process.env.OPENAI_VISION_MODEL?.trim()||"default: gpt-4.1-mini"});
  checks.push({name:"copy_model",ok:true,detail:process.env.OPENAI_COPY_MODEL?.trim()||process.env.OPENAI_VISION_MODEL?.trim()||"default: gpt-4.1-mini"});
  const ready=checks.every(x=>x.ok);
  console.log(JSON.stringify({ready,checks},null,2));
  if(!ready) process.exitCode=1;
}

main().catch(error=>{
  console.error("Agent readiness check failed:",error instanceof Error?error.message:"unknown error");
  process.exitCode=1;
});
