import type { PlatformMetricWindow } from "../../domain/model.js";
export interface MetricWindowIntegrity {
 listingId:string; windows:number; contiguous:boolean; overlapping:boolean; gaps:Array<{from:string;to:string}>;
 evidenceFrom?:string;evidenceTo?:string;
}
export function inspectMetricWindowIntegrity(listingId:string,windows:readonly PlatformMetricWindow[],source:PlatformMetricWindow["source"]="avito"):MetricWindowIntegrity{
 const rows=windows.filter(x=>x.listingId===listingId&&x.source===source).slice().sort((a,b)=>a.from.localeCompare(b.from)||a.to.localeCompare(b.to));
 const gaps:Array<{from:string;to:string}>=[];let overlapping=false;
 for(let i=0;i<rows.length;i++){const w=rows[i]!;if(!(w.from<w.to))throw new Error("Metric window must satisfy from < to");if(i){const prev=rows[i-1]!;if(w.from<prev.to)overlapping=true;else if(w.from>prev.to)gaps.push({from:prev.to,to:w.from});}}
 const contiguous=rows.length>0&&!overlapping&&gaps.length===0;
 return{listingId,windows:rows.length,contiguous,overlapping,gaps,...(contiguous?{evidenceFrom:rows[0]!.from,evidenceTo:rows[rows.length-1]!.to}:{})};
}
