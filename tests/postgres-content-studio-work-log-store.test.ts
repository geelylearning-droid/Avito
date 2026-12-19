import assert from "node:assert/strict";
import test from "node:test";
import { PostgresContentStudioWorkLogStore } from "../src/infrastructure/db/postgres-content-studio-work-log-store.js";

const activeRow = {
  id:"session-1",operator_id:"operator",property_id:"property-1",task_type:"COPY_REVIEW",
  started_at:"2026-12-19T10:00:00.000Z",ended_at:null,duration_seconds:125,
};

test("work log starts a task only when the operator has no active session", async () => {
  const calls:Array<{sql:string;params?:unknown[]}>=[];
  const db={
    async query(sql:string,params?:unknown[]) {
      calls.push({sql,params});
      if(sql.includes("FROM content_studio_work_sessions WHERE operator_id")) return {rows:[],rowCount:0};
      if(sql.includes("INSERT INTO content_studio_work_sessions")) return {rows:[activeRow],rowCount:1};
      return {rows:[],rowCount:0};
    },
  };
  const store=new PostgresContentStudioWorkLogStore(db);
  const session=await store.start({operatorId:"operator",propertyId:"property-1",taskType:"COPY_REVIEW"});
  assert.equal(session.operatorId,"operator");
  assert.equal(session.propertyId,"property-1");
  assert.equal(session.taskType,"COPY_REVIEW");
  assert.match(calls[1]?.sql??"",/INSERT INTO content_studio_work_sessions/);
});

test("work log refuses to start a second task for the same operator", async () => {
  const db={
    async query(sql:string) {
      if(sql.includes("FROM content_studio_work_sessions WHERE operator_id")) return {rows:[activeRow],rowCount:1};
      throw new Error("INSERT must not be attempted while a session is active");
    },
  };
  const store=new PostgresContentStudioWorkLogStore(db);
  await assert.rejects(
    store.start({operatorId:"operator",propertyId:"property-2",taskType:"PASSPORT"}),
    /уже запущен учёт времени/,
  );
});

test("work log stops the active session and returns server-measured duration", async () => {
  const stopped={...activeRow,ended_at:"2026-12-19T10:02:05.000Z",duration_seconds:125};
  let sqlSeen="";
  const db={
    async query(sql:string) { sqlSeen=sql; return {rows:[stopped],rowCount:1}; },
  };
  const store=new PostgresContentStudioWorkLogStore(db);
  const session=await store.stop("operator");
  assert.match(sqlSeen,/SET ended_at=GREATEST\(NOW\(\),started_at\+INTERVAL '1 millisecond'\)/);
  assert.equal(session?.durationSeconds,125);
  assert.equal(session?.endedAt,"2026-12-19T10:02:05.000Z");
});

test("work log reports per-task totals without treating missing sessions as zero rows", async () => {
  const db={
    async query(sql:string) {
      if(sql.includes("GROUP BY task_type")) return {rows:[
        {task_type:"COPY_REVIEW",duration_seconds:600,sessions:2},
        {task_type:"PASSPORT",duration_seconds:300,sessions:1},
      ],rowCount:2};
      return {rows:[activeRow],rowCount:1};
    },
  };
  const store=new PostgresContentStudioWorkLogStore(db);
  const result=await store.listForProperty("property-1");
  assert.equal(result.sessions.length,1);
  assert.equal(result.totalsByTask.length,2);
  assert.equal(result.totalDurationSeconds,900);
});
