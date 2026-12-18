import { createHash, randomUUID } from "node:crypto";
import {
  fingerprintBulkHeaders,
  validateBulkFieldMapping,
  type BulkFieldMappingDefinition,
} from "../../application/bulk-publication/field-mapping.js";
import type { BulkBatchDb } from "./postgres-bulk-publication-batch-store.js";

export interface CreateBulkMappingTemplateVersionInput {
  ownerUserId: string;
  createdByUserId: string;
  templateKey: string;
  expectedLatestVersion: number;
  name: string;
  sourceHeaders: readonly string[];
  definition: BulkFieldMappingDefinition;
}
export interface BulkMappingTemplateVersion {
  id: string;
  templateKey: string;
  version: number;
  name: string;
  sourceNamespace: string;
  headerFingerprint: string;
  sourceHeaders: string[];
  definition: BulkFieldMappingDefinition;
  definitionSha256: string;
  createdAt: string;
}
export interface BulkMappingTemplateSummary {
  templateKey: string;
  latestVersion: number;
  name: string;
  sourceNamespace: string;
  headerFingerprint: string;
  createdAt: string;
}
function requiredText(value: string, field: string, max: number): string {
  const normalized=value.trim();
  if(!normalized||normalized.length>max)throw new Error(field+" must contain between 1 and "+max+" characters.");
  return normalized;
}
function validUuid(value:string):boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function normalizedHeader(value:string):string {
  return value.trim().normalize("NFKC").toLocaleLowerCase("en-US");
}
function canonicalize(value:unknown):unknown {
  if(Array.isArray(value))return value.map(canonicalize);
  if(value&&typeof value==="object"){
    const input=value as Record<string,unknown>,output=Object.create(null) as Record<string,unknown>;
    for(const key of Object.keys(input).sort())output[key]=canonicalize(input[key]);
    return output;
  }
  return value;
}
function stableJson(value:unknown):string {
  const serialized=JSON.stringify(canonicalize(value));
  if(serialized===undefined)throw new Error("Mapping template must be JSON serializable.");
  return serialized;
}
function mapVersion(row:Record<string,unknown>):BulkMappingTemplateVersion {
  return {
    id:String(row.id),templateKey:String(row.template_key),version:Number(row.template_version),
    name:String(row.name),sourceNamespace:String(row.source_namespace),
    headerFingerprint:String(row.header_fingerprint).trim(),
    sourceHeaders:row.source_headers as string[],
    definition:row.mapping_definition as BulkFieldMappingDefinition,
    definitionSha256:String(row.definition_sha256).trim(),
    createdAt:new Date(String(row.created_at)).toISOString(),
  };
}
export class PostgresBulkPublicationMappingTemplateStore {
  constructor(private readonly db:BulkBatchDb) {}
  async createVersion(input:CreateBulkMappingTemplateVersionInput):Promise<BulkMappingTemplateVersion> {
    if(!validUuid(input.ownerUserId)||!validUuid(input.createdByUserId))throw new Error("Template owner and creator must be valid employee UUIDs.");
    const templateKey=requiredText(input.templateKey,"templateKey",120);
    const name=requiredText(input.name,"name",120);
    if(!Number.isInteger(input.expectedLatestVersion)||input.expectedLatestVersion<0||input.expectedLatestVersion>=10000)
      throw new Error("expectedLatestVersion must be an integer between 0 and 9999.");
    if(!input.definition||typeof input.definition!=="object"||input.definition.templateId!==templateKey)throw new Error("Mapping definition templateId must match templateKey.");
    if(typeof input.definition.sourceNamespace!=="string"||input.definition.sourceNamespace.trim().length<1||input.definition.sourceNamespace.length>160)
      throw new Error("Mapping sourceNamespace is invalid.");
    if(!Array.isArray(input.sourceHeaders)||input.sourceHeaders.length<1||input.sourceHeaders.length>128)
      throw new Error("A mapping template requires between 1 and 128 source headers.");
    if(input.sourceHeaders.some(h=>typeof h!=="string"||!h.trim()||h.length>200))
      throw new Error("Source headers must be non-empty strings of at most 200 characters.");
    const normalized=input.sourceHeaders.map(normalizedHeader);
    if(new Set(normalized).size!==normalized.length)throw new Error("Source headers contain duplicate normalized names.");
    const expectedVersion=input.expectedLatestVersion+1;
    if(input.definition.templateVersion!==expectedVersion)throw new Error("Mapping definition version must be the next immutable template version.");
    const issues=validateBulkFieldMapping(input.definition,input.sourceHeaders);
    if(issues.length)throw new Error("Mapping definition is invalid: "+issues.map(x=>x.code).join(", "));
    const definitionJson=stableJson(input.definition);
    const headersJson=stableJson(input.sourceHeaders);
    const definitionSha256=createHash("sha256").update(definitionJson+"\n"+headersJson,"utf8").digest("hex");
    const client=await this.db.connect();
    try{
      await client.query("BEGIN");
      // Serialize version allocation for one owner/template without locking unrelated templates.
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",[input.ownerUserId+":"+templateKey]);
      const latest=await client.query(
        "SELECT COALESCE(MAX(template_version),0)::int AS latest_version FROM bulk_publication_mapping_templates WHERE owner_user_id=$1::uuid AND template_key=$2",
        [input.ownerUserId,templateKey],
      );
      const latestVersion=Number(latest.rows[0]?.latest_version??0);
      if(latestVersion!==input.expectedLatestVersion)throw new Error("Mapping template version changed; refresh before saving a new version.");
      const inserted=await client.query(
        `INSERT INTO bulk_publication_mapping_templates
          (id,owner_user_id,template_key,template_version,name,source_namespace,header_fingerprint,
           source_headers,mapping_definition,definition_sha256,created_by_user_id)
         VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11::uuid)
         RETURNING id::text,template_key,template_version,name,source_namespace,header_fingerprint,
           source_headers,mapping_definition,definition_sha256,created_at`,
        [randomUUID(),input.ownerUserId,templateKey,expectedVersion,name,input.definition.sourceNamespace,
          input.definition.headerFingerprint,headersJson,definitionJson,definitionSha256,input.createdByUserId],
      );
      const row=inserted.rows[0];
      if(!row)throw new Error("Mapping template version was not persisted.");
      await client.query("COMMIT");
      return mapVersion(row);
    }catch(error){
      await client.query("ROLLBACK").catch(()=>undefined);
      throw error;
    }finally{client.release();}
  }
  async listLatest(ownerUserId:string,limit=50):Promise<BulkMappingTemplateSummary[]> {
    if(!validUuid(ownerUserId))throw new Error("ownerUserId must be a valid employee UUID.");
    if(!Number.isInteger(limit)||limit<1||limit>100)throw new Error("limit must be between 1 and 100.");
    const result=await this.db.query(
      `SELECT DISTINCT ON (template_key) template_key,template_version,name,source_namespace,
        header_fingerprint,created_at
       FROM bulk_publication_mapping_templates
       WHERE owner_user_id=$1::uuid
       ORDER BY template_key,template_version DESC
       LIMIT $2`,
      [ownerUserId,limit],
    );
    return result.rows.map(row=>({
      templateKey:String(row.template_key),latestVersion:Number(row.template_version),
      name:String(row.name),sourceNamespace:String(row.source_namespace),
      headerFingerprint:String(row.header_fingerprint).trim(),
      createdAt:new Date(String(row.created_at)).toISOString(),
    }));
  }
  async getVersion(ownerUserId:string,templateKey:string,version:number):Promise<BulkMappingTemplateVersion|undefined> {
    if(!validUuid(ownerUserId))throw new Error("ownerUserId must be a valid employee UUID.");
    const key=requiredText(templateKey,"templateKey",120);
    if(!Number.isInteger(version)||version<1||version>10000)throw new Error("version must be between 1 and 10000.");
    const result=await this.db.query(
      `SELECT id::text,template_key,template_version,name,source_namespace,header_fingerprint,
        source_headers,mapping_definition,definition_sha256,created_at
       FROM bulk_publication_mapping_templates
       WHERE owner_user_id=$1::uuid AND template_key=$2 AND template_version=$3`,
      [ownerUserId,key,version],
    );
    const row=result.rows[0];
    return row?mapVersion(row):undefined;
  }
  async applyToBatch(input:{ownerUserId:string;createdByUserId:string;batchId:string;templateKey:string;version:number}):Promise<{
    batchId:string;templateId:string;templateKey:string;templateVersion:number;
    sourceHeaderFingerprint:string;sourceHeaders:string[];definition:BulkFieldMappingDefinition;
    templateDefinitionSha256:string;snapshotSha256:string;createdAt:string;
  }> {
    if(!validUuid(input.ownerUserId)||!validUuid(input.createdByUserId)||!validUuid(input.batchId))
      throw new Error("Owner, actor and batch IDs must be valid employee UUIDs.");
    const key=requiredText(input.templateKey,"templateKey",120);
    if(!Number.isInteger(input.version)||input.version<1||input.version>10000)
      throw new Error("version must be between 1 and 10000.");
    const client=await this.db.connect();
    try{
      await client.query("BEGIN");
      const batchResult=await client.query(
        `SELECT id::text,created_by_user_id::text,status,source_headers,source_header_fingerprint
         FROM bulk_publication_batches WHERE id=$1::uuid FOR UPDATE`,
        [input.batchId],
      );
      const batch=batchResult.rows[0];
      if(!batch||String(batch.created_by_user_id)!==input.ownerUserId)
        throw new Error("Batch not found in the requested owner scope.");
      if(String(batch.status)!=="IMPORTED")
        throw new Error("A mapping snapshot can only be applied to an imported batch that has not been queued.");
      if(!Array.isArray(batch.source_headers)||!batch.source_header_fingerprint)
        throw new Error("This batch has no persisted source headers; re-import it before applying a mapping template.");
      const sourceHeaders=batch.source_headers as string[];
      const sourceHeaderFingerprint=String(batch.source_header_fingerprint).trim();
      if(fingerprintBulkHeaders(sourceHeaders)!==sourceHeaderFingerprint)
        throw new Error("Persisted batch source-header fingerprint is invalid.");
      const templateResult=await client.query(
        `SELECT id::text,template_key,template_version,header_fingerprint,source_headers,
          mapping_definition,definition_sha256
         FROM bulk_publication_mapping_templates
         WHERE owner_user_id=$1::uuid AND template_key=$2 AND template_version=$3
         FOR SHARE`,
        [input.ownerUserId,key,input.version],
      );
      const template=templateResult.rows[0];
      if(!template)throw new Error("Mapping template version not found in the requested owner scope.");
      const templateHeaderFingerprint=String(template.header_fingerprint).trim();
      const templateSourceHeaders=template.source_headers as string[];
      if(!Array.isArray(templateSourceHeaders)||fingerprintBulkHeaders(templateSourceHeaders)!==templateHeaderFingerprint)
        throw new Error("Stored mapping template source-header fingerprint is invalid.");
      if(templateHeaderFingerprint!==sourceHeaderFingerprint)
        throw new Error("Mapping template headers do not match the imported batch; create or select a matching template.");
      const definition=template.mapping_definition as BulkFieldMappingDefinition;
      const issues=validateBulkFieldMapping(definition,sourceHeaders);
      if(issues.length)throw new Error("Stored mapping template failed revalidation: "+issues.map(x=>x.code).join(", "));
      const templateDefinitionSha256=String(template.definition_sha256).trim();
      const snapshotMaterial={
        batchId:input.batchId,ownerUserId:input.ownerUserId,templateId:String(template.id),
        templateKey:key,templateVersion:Number(template.template_version),
        sourceHeaderFingerprint,sourceHeaders,definition,templateDefinitionSha256,
      };
      const snapshotSha256=createHash("sha256").update(stableJson(snapshotMaterial),"utf8").digest("hex");
      const inserted=await client.query(
        `INSERT INTO bulk_publication_batch_mapping_snapshots
          (batch_id,owner_user_id,template_id,template_version,source_header_fingerprint,
           source_headers,mapping_definition,template_definition_sha256,snapshot_sha256,created_by_user_id)
         VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10::uuid)
         ON CONFLICT (batch_id) DO NOTHING
         RETURNING batch_id::text,template_id::text,template_version,source_header_fingerprint,
           source_headers,mapping_definition,template_definition_sha256,snapshot_sha256,created_at`,
        [input.batchId,input.ownerUserId,String(template.id),Number(template.template_version),
          sourceHeaderFingerprint,stableJson(sourceHeaders),stableJson(definition),templateDefinitionSha256,
          snapshotSha256,input.createdByUserId],
      );
      let row=inserted.rows[0];
      if(!row){
        const existing=await client.query(
          `SELECT batch_id::text,template_id::text,template_version,source_header_fingerprint,
            source_headers,mapping_definition,template_definition_sha256,snapshot_sha256,created_at
           FROM bulk_publication_batch_mapping_snapshots
           WHERE batch_id=$1::uuid AND owner_user_id=$2::uuid`,
          [input.batchId,input.ownerUserId],
        );
        row=existing.rows[0];
        if(!row||String(row.snapshot_sha256).trim()!==snapshotSha256)
          throw new Error("A different immutable mapping snapshot is already attached to this batch.");
      }
      await client.query(
        `UPDATE bulk_publication_batches SET mapping_status='QUEUED', mapping_next_sequence=1,
           mapping_started_at=NULL, mapping_completed_at=NULL, updated_at=now()
         WHERE id=$1::uuid AND created_by_user_id=$2::uuid AND mapping_status='NOT_QUEUED'`,
        [input.batchId,input.ownerUserId],
      );
      await client.query("COMMIT");
      return {
        batchId:String(row.batch_id),templateId:String(row.template_id),templateKey:key,
        templateVersion:Number(row.template_version),sourceHeaderFingerprint:String(row.source_header_fingerprint).trim(),
        sourceHeaders:row.source_headers as string[],definition:row.mapping_definition as BulkFieldMappingDefinition,
        templateDefinitionSha256:String(row.template_definition_sha256).trim(),
        snapshotSha256:String(row.snapshot_sha256).trim(),createdAt:new Date(String(row.created_at)).toISOString(),
      };
    }catch(error){
      await client.query("ROLLBACK").catch(()=>undefined);
      throw error;
    }finally{client.release();}
  }

}
