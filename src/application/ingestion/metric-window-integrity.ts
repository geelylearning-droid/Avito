import type { PlatformMetricWindow } from "../../domain/model.js";
export interface MetricWindowIntegrity {
 listingId:string; windows:number; contiguous:boolean; overlapping:boolean; gaps:Array<{from:string;to:string}>;
 evidenceFrom?:string;evidenceTo?:string;
}
export function inspectMetricWindowIntegrity(listingId:string,windows:readonly PlatformMetricWindow[],source:PlatformMetricWindow["source"]="avito"):MetricWindowIntegrity{
 const rows=windows.filter(x=>x.listingId===listingId&&x.source===source)
  .map(row=>({row,fromMs:Date.parse(row.from),toMs:Date.parse(row.to)}));
 for(const item of rows){
  if(!Number.isFinite(item.fromMs)||!Number.isFinite(item.toMs)||item.fromMs>=item.toMs)
   throw new Error("Metric window must have valid timestamps and satisfy from < to");
 }
 rows.sort((a,b)=>a.fromMs-b.fromMs||a.toMs-b.toMs);
 const gaps:Array<{from:string;to:string}>=[];let overlapping=false;
 for(let i=1;i<rows.length;i++){
  const previous=rows[i-1]!,current=rows[i]!;
  if(current.fromMs<previous.toMs)overlapping=true;
  else if(current.fromMs>previous.toMs)gaps.push({from:previous.row.to,to:current.row.from});
 }
 const contiguous=rows.length>0&&!overlapping&&gaps.length===0;
 return{listingId,windows:rows.length,contiguous,overlapping,gaps,...(contiguous?{evidenceFrom:rows[0]!.row.from,evidenceTo:rows[rows.length-1]!.row.to}:{})};
}
