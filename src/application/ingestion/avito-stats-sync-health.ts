export interface AvitoStatsSyncRun{status:"RUNNING"|"SUCCEEDED"|"FAILED";startedAt:string;completedAt?:string;requested:number;received:number;saved:number;errorMessage?:string;}
export interface AvitoStatsSyncHealth{status:"HEALTHY"|"DEGRADED"|"UNKNOWN";lastStatus?:AvitoStatsSyncRun["status"];lastSuccessAt?:string;consecutiveFailures:number;reason:string;}
export function assessAvitoStatsSyncHealth(runs:readonly AvitoStatsSyncRun[],now:string,maxAgeHours=36):AvitoStatsSyncHealth{
 const ordered=[...runs].sort((a,b)=>b.startedAt.localeCompare(a.startedAt));
 const last=ordered[0]; if(!last)return{status:"UNKNOWN",consecutiveFailures:0,reason:"no_sync_history"};
 let failures=0;for(const run of ordered){if(run.status!=="FAILED")break;failures++;}
 const success=ordered.find(x=>x.status==="SUCCEEDED");
 const age=success?Date.parse(now)-Date.parse(success.completedAt??success.startedAt):Infinity;
 if(last.status==="RUNNING")return{status:"DEGRADED",lastStatus:last.status,lastSuccessAt:success?.completedAt,consecutiveFailures:failures,reason:"sync_still_running"};
 if(!success)return{status:"DEGRADED",lastStatus:last.status,consecutiveFailures:failures,reason:"no_successful_sync"};
 if(failures>0)return{status:"DEGRADED",lastStatus:last.status,lastSuccessAt:success.completedAt,consecutiveFailures:failures,reason:"recent_sync_failures"};
 if(!Number.isFinite(age)||age>maxAgeHours*3600000)return{status:"DEGRADED",lastStatus:last.status,lastSuccessAt:success.completedAt,consecutiveFailures:0,reason:"last_success_stale"};
 return{status:"HEALTHY",lastStatus:last.status,lastSuccessAt:success.completedAt,consecutiveFailures:0,reason:"recent_successful_sync"};
}
