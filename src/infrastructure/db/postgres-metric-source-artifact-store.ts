import {createHash,randomUUID} from "node:crypto";

interface DbPool {query(sql:string,params?:unknown[]):Promise<{rows:Array<Record<string,unknown>>}>}
export interface StoredMetricSourceArtifact {
 id:string;fileName:string;mediaType:"text/csv";byteSize:number;sha256:string;uploadedAt:string;
}
export type MetricArtifactVerification =
 | {status:"VERIFIED";artifact:StoredMetricSourceArtifact}
 | {status:"MISSING"}
 | {status:"HASH_MISMATCH"};

/** Stores original CSV bytes so the submitted snapshot can be tied to a durable source artifact. */
export class PostgresMetricSourceArtifactStore {
 constructor(private readonly db:DbPool){}

 async create(fileName:string,mediaType:string,bytes:Buffer):Promise<StoredMetricSourceArtifact>{
  if(mediaType.split(";")[0]?.trim().toLowerCase()!=="text/csv")throw new Error("Поддерживаются только CSV-файлы (text/csv).");
  if(!bytes.length||bytes.length>10*1024*1024)throw new Error("Размер CSV должен быть от 1 байта до 10 МБ.");
  let decoded:string;
  try{decoded=new TextDecoder("utf-8",{fatal:true}).decode(bytes);}catch{throw new Error("CSV должен быть в кодировке UTF-8.");}
  if(decoded.includes("\u0000"))throw new Error("CSV содержит недопустимый нулевой символ.");
  const safeName=fileName.replace(/[\\/]/g,"_").replace(/[^\p{L}\p{N}._ -]/gu,"_").trim().slice(0,255);
  if(!safeName||!safeName.toLowerCase().endsWith(".csv"))throw new Error("Укажите имя файла с расширением .csv.");
  const id=randomUUID(),sha256=createHash("sha256").update(bytes).digest("hex");
  const result=await this.db.query(
   "INSERT INTO description_metric_source_artifacts(id,file_name,media_type,byte_size,sha256,content) VALUES($1,$2,'text/csv',$3,$4,$5) RETURNING uploaded_at",
   [id,safeName,bytes.length,sha256,bytes]);
  const row=result.rows[0];if(!row)throw new Error("Не удалось сохранить исходный файл метрик.");
  return {id,fileName:safeName,mediaType:"text/csv",byteSize:bytes.length,sha256,uploadedAt:new Date(String(row.uploaded_at)).toISOString()};
 }

 async verify(reference:string,expectedSha256:string):Promise<MetricArtifactVerification>{
  if(!/^[0-9a-f-]{36}$/i.test(reference)||!/^[a-f0-9]{64}$/i.test(expectedSha256))return {status:"MISSING"};
  const result=await this.db.query(
   "SELECT id,file_name,media_type,byte_size,sha256,content,uploaded_at FROM description_metric_source_artifacts WHERE id=$1",
   [reference]);
  const row=result.rows[0];if(!row)return {status:"MISSING"};
  const bytes=Buffer.isBuffer(row.content)?row.content:Buffer.from(row.content as Uint8Array);
  const actual=createHash("sha256").update(bytes).digest("hex");
  const stored=String(row.sha256).trim();
  if(actual!==stored||actual!==expectedSha256.toLowerCase()||bytes.length!==Number(row.byte_size))return {status:"HASH_MISMATCH"};
  return {status:"VERIFIED",artifact:{id:String(row.id),fileName:String(row.file_name),mediaType:"text/csv",
   byteSize:Number(row.byte_size),sha256:actual,uploadedAt:new Date(String(row.uploaded_at)).toISOString()}};
 }
}
