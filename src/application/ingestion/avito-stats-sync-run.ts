import { randomUUID } from "node:crypto";
import { syncAvitoStats, type AvitoStatsSource, type AvitoStatsStore } from "./sync-avito-stats.js";
export interface AvitoStatsSyncRunStore {
 start(input:{id:string;accountId:number;from:string;to:string;startedAt:string}):Promise<void>;
 finish(input:{id:string;status:"SUCCEEDED"|"FAILED";completedAt:string;requested:number;received:number;saved:number;errorMessage?:string}):Promise<void>;
}
export async function runTrackedAvitoStatsSync(input:{
 source:AvitoStatsSource;store:AvitoStatsStore;runStore:AvitoStatsSyncRunStore;
 accountId:number;from:string;to:string;capturedAt:string;startedAt?:string;runId?:string;
}):Promise<{runId:string;result:{requested:number;received:number;saved:number}}>{
 const runId=input.runId??randomUUID(),startedAt=input.startedAt??new Date().toISOString();
 await input.runStore.start({id:runId,accountId:input.accountId,from:input.from,to:input.to,startedAt});
 try{
  const result=await syncAvitoStats(input);
  await input.runStore.finish({id:runId,status:"SUCCEEDED",completedAt:new Date().toISOString(),...result});
  return{runId,result};
 }catch(error){
  const message=error instanceof Error?error.message:String(error);
  await input.runStore.finish({id:runId,status:"FAILED",completedAt:new Date().toISOString(),requested:0,received:0,saved:0,errorMessage:message.slice(0,2000)});
  throw error;
 }
}
