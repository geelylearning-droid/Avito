import { createHash, randomUUID } from "node:crypto";
import type { PropertyPassportExtraction, PassportFactKey } from "../../application/content/property-passport.js";

interface QueryResult { rows: Record<string, unknown>[]; rowCount?: number | null }
interface DbClient {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  connect(): Promise<{ query(sql: string, params?: unknown[]): Promise<QueryResult>; release(): void }>;
}
export type PassportFactReviewStatus = "EXTRACTED_UNCONFIRMED" | "USER_CONFIRMED" | "CONFLICTING" | "MISSING" | "UNVERIFIED";
export interface PassportDocumentInput {
  fileName: string; format: "DOCX" | "PDF" | "TXT"; bytes: Uint8Array; extraction: PropertyPassportExtraction;
}
const allowedKeys = new Set<PassportFactKey>(["propertyType","rooms","areaM2","kitchenAreaM2","floor","floorsTotal","priceRubles","city","district","complex","address","renovation","layout","view","transport","infrastructure"]);
function mapFact(row: Record<string, unknown>) {
  return { id:String(row.id), key:String(row.fact_key), value:row.fact_value, status:String(row.status), sources:row.sources,
    confirmedBy:row.confirmed_by ?? null, confirmedAt:row.confirmed_at ? new Date(String(row.confirmed_at)).toISOString() : null };
}
export class PostgresPropertyPassportStore {
  constructor(private readonly db: DbClient) {}
  async create(input: PassportDocumentInput, label?: string) {
    if (input.bytes.byteLength < 1 || input.bytes.byteLength > 10 * 1024 * 1024) throw new Error("Размер документа должен быть от 1 байта до 10 МБ");
    if (!input.fileName.trim() || input.fileName.length > 180) throw new Error("Некорректное имя документа");
    const client=await this.db.connect(), objectId=randomUUID(), documentId=randomUUID();
    const hash=createHash("sha256").update(input.bytes).digest("hex");
    try {
      await client.query("BEGIN");
      await client.query("INSERT INTO property_passport_objects(id,label,status) VALUES($1,$2,'NEEDS_REVIEW')",[objectId,(label?.trim() || input.fileName).slice(0,240)]);
      await client.query(
        "INSERT INTO property_passport_documents(id,object_id,file_name,format,byte_size,sha256,content,extraction) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)",
        [documentId,objectId,input.fileName,input.format,input.bytes.byteLength,hash,Buffer.from(input.bytes),JSON.stringify(input.extraction)]);
      await client.query("INSERT INTO property_passport_events(object_id,event_type,actor,payload) VALUES($1,'OBJECT_CREATED','system',$2::jsonb),($1,'DOCUMENT_UPLOADED','system',$3::jsonb)",
        [objectId,JSON.stringify({label:label ?? input.fileName}),JSON.stringify({documentId,fileName:input.fileName,sha256:hash,byteSize:input.bytes.byteLength})]);
      for(const key of input.extraction.missingSuggestedFields){
        const inserted=await client.query(
          "INSERT INTO property_passport_facts(object_id,document_id,fact_key,fact_value,status,sources) VALUES($1,$2,$3,NULL,'MISSING','[]'::jsonb) RETURNING id",
          [objectId,documentId,key]);
        await client.query("INSERT INTO property_passport_events(object_id,fact_id,event_type,actor,payload) VALUES($1,$2,'FACT_EXTRACTED','system',$3::jsonb)",
          [objectId,inserted.rows[0]?.id,JSON.stringify({key,status:"MISSING",reason:"required_field_not_found_in_source"})]);
      }
      for(const fact of input.extraction.facts){
        if(!allowedKeys.has(fact.key)) continue;
        const inserted=await client.query(
          "INSERT INTO property_passport_facts(object_id,document_id,fact_key,fact_value,status,sources) VALUES($1,$2,$3,$4::jsonb,$5,$6::jsonb) RETURNING id",
          [objectId,documentId,fact.key,JSON.stringify(fact.value),fact.status,JSON.stringify(fact.sources)]);
        await client.query("INSERT INTO property_passport_events(object_id,fact_id,event_type,actor,payload) VALUES($1,$2,'FACT_EXTRACTED','system',$3::jsonb)",
          [objectId,inserted.rows[0]?.id,JSON.stringify({key:fact.key,value:fact.value,status:fact.status})]);
      }
      await client.query("COMMIT");
      return this.get(objectId);
    } catch(error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }
  async get(id:string) {
    const [objects,documents,facts,events]=await Promise.all([
      this.db.query("SELECT * FROM property_passport_objects WHERE id=$1",[id]),
      this.db.query("SELECT id,file_name,format,byte_size,sha256,uploaded_at FROM property_passport_documents WHERE object_id=$1 ORDER BY uploaded_at DESC",[id]),
      this.db.query("SELECT * FROM property_passport_facts WHERE object_id=$1 ORDER BY fact_key",[id]),
      this.db.query("SELECT id,event_type,actor,occurred_at,payload FROM property_passport_events WHERE object_id=$1 ORDER BY occurred_at,id",[id])
    ]);
    const object=objects.rows[0]; if(!object) return undefined;
    return {id:String(object.id),label:String(object.label),status:String(object.status),createdAt:new Date(String(object.created_at)).toISOString(),
      updatedAt:new Date(String(object.updated_at)).toISOString(),documents:documents.rows.map(x=>({id:String(x.id),fileName:String(x.file_name),format:String(x.format),byteSize:Number(x.byte_size),sha256:String(x.sha256),uploadedAt:new Date(String(x.uploaded_at)).toISOString()})),
      facts:facts.rows.map(mapFact),events:events.rows.map(x=>({id:String(x.id),type:String(x.event_type),actor:String(x.actor),occurredAt:new Date(String(x.occurred_at)).toISOString(),payload:x.payload}))};
  }
  async list() {
    const result=await this.db.query("SELECT o.id,o.label,o.status,o.updated_at,COUNT(f.id)::int AS facts_count,COUNT(f.id) FILTER(WHERE f.status='USER_CONFIRMED')::int AS confirmed_count FROM property_passport_objects o LEFT JOIN property_passport_facts f ON f.object_id=o.id GROUP BY o.id ORDER BY o.updated_at DESC LIMIT 100");
    return result.rows.map(x=>({id:String(x.id),label:String(x.label),status:String(x.status),factsCount:Number(x.facts_count),confirmedCount:Number(x.confirmed_count),updatedAt:new Date(String(x.updated_at)).toISOString()}));
  }
  async reviewFact(objectId:string,key:PassportFactKey,value:unknown,status:PassportFactReviewStatus,actor:string) {
    if(!allowedKeys.has(key)) throw new Error("Неизвестное поле паспорта объекта");
    if(!["USER_CONFIRMED","UNVERIFIED","MISSING","CONFLICTING"].includes(status)) throw new Error("Недопустимый статус подтверждения");
    if(status==="USER_CONFIRMED" && (value===null || value===undefined || (typeof value!=="string" && typeof value!=="number"))) throw new Error("Для подтверждения требуется значение");
    if(typeof actor!=="string" || !actor.trim() || actor.length>120) throw new Error("Укажите сотрудника, подтвердившего факт");
    const client=await this.db.connect();
    try {
      await client.query("BEGIN");
      const prior=await client.query("SELECT * FROM property_passport_facts WHERE object_id=$1 AND fact_key=$2 FOR UPDATE",[objectId,key]);
      if(!prior.rows.length){await client.query("ROLLBACK");return false;}
      const row=prior.rows[0]!, id=String(row.id), eventType=status==="USER_CONFIRMED"&&row.status==="CONFLICTING"?"CONFLICT_RESOLVED":status==="USER_CONFIRMED"?"FACT_CONFIRMED":status==="MISSING"?"FACT_REJECTED":"FACT_EDITED";
      await client.query("UPDATE property_passport_facts SET fact_value=$3::jsonb,status=$4,confirmed_by=$5,confirmed_at=$6,updated_at=now() WHERE id=$1 AND object_id=$2",
        [id,objectId,JSON.stringify(value ?? null),status,status==="USER_CONFIRMED"?actor.trim():null,status==="USER_CONFIRMED"?new Date().toISOString():null]);
      await client.query("INSERT INTO property_passport_events(object_id,fact_id,event_type,actor,payload) VALUES($1,$2,$3,$4,$5::jsonb)",
        [objectId,id,eventType,actor.trim(),JSON.stringify({key,previousValue:row.fact_value,nextValue:value ?? null,status})]);
      const counts=await client.query("SELECT COUNT(*) FILTER(WHERE status='USER_CONFIRMED')::int AS confirmed,COUNT(*)::int AS total,COUNT(*) FILTER(WHERE status IN ('CONFLICTING','UNVERIFIED'))::int AS blocked FROM property_passport_facts WHERE object_id=$1",[objectId]);
      const c=counts.rows[0]!;
      const objectStatus=Number(c.total)>0 && Number(c.confirmed)===Number(c.total) ? "READY" : Number(c.blocked)>0 ? "BLOCKED" : "NEEDS_REVIEW";
      await client.query("UPDATE property_passport_objects SET status=$2,updated_at=now() WHERE id=$1",[objectId,objectStatus]);
      await client.query("COMMIT"); return true;
    } catch(error){await client.query("ROLLBACK");throw error;} finally{client.release();}
  }
  async confirmedFacts(objectId:string) {
    const result=await this.db.query("SELECT fact_key,fact_value,document_id,confirmed_by,confirmed_at,sources FROM property_passport_facts WHERE object_id=$1 AND status='USER_CONFIRMED' ORDER BY fact_key",[objectId]);
    return result.rows.map(x=>({key:String(x.fact_key),value:x.fact_value,documentId:String(x.document_id),sources:x.sources,confirmedBy:String(x.confirmed_by),confirmedAt:new Date(String(x.confirmed_at)).toISOString()}));
  }
}
