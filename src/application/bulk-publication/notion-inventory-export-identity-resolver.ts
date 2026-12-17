import { BulkPreparationIdentityConflictError } from "./preparation-contract.js";
import type { BulkPreparationIdentity, BulkPreparationIdentityResolver } from "./preparation-worker.js";
import type { BulkPreparationItem } from "../../infrastructure/db/postgres-bulk-publication-preparation-store.js";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const AUTHORIZED_AGENCY_RELATIONSHIPS=new Set(["Собственный","В работе по договору","Партнёрский"]);

function text(fields:Record<string,unknown>,key:string):string|undefined {
  const value=fields[key];
  return typeof value==="string"&&value.trim()?value.trim():undefined;
}
function validReviewDate(value:string|undefined):boolean {
  if(!value)return false;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value)&&!/[T ]/.test(value))return false;
  return Number.isFinite(Date.parse(value));
}

/**
 * Resolves the exact canonical property/passport IDs carried by a reviewed Notion
 * inventory CSV/XLSX export. The source namespace itself is supplied by the
 * immutable mapping snapshot, never by an imported column.
 *
 * Notion review fields are assertions, not authorization. The identity binder
 * must still re-check the employee grant, existing property and REVIEWED passport.
 */
export class NotionInventoryExportIdentityResolver implements BulkPreparationIdentityResolver {
  async resolve(
    sourceNamespace:string,
    sourceId:string,
    item:BulkPreparationItem,
  ):Promise<BulkPreparationIdentity|undefined> {
    const fields=item.mappedFields;
    if(!sourceNamespace.trim()||sourceNamespace.length>160||item.sourceNamespace!==sourceNamespace) {
      throw new BulkPreparationIdentityConflictError("The immutable mapping snapshot has no valid or matching Notion source namespace.");
    }
    if(text(fields,"sourceNamespaceCheck")!==sourceNamespace) {
      throw new BulkPreparationIdentityConflictError("The exported Notion source_namespace does not match the immutable mapping snapshot namespace.");
    }
    if(!item.sourceId||item.sourceId!==sourceId||text(fields,"sourceId")!==sourceId) {
      throw new BulkPreparationIdentityConflictError("The persisted source ID and mapped Notion source_record_id do not match exactly.");
    }
    const propertyId=text(fields,"verifiedPropertyId");
    const passportId=text(fields,"verifiedPassportId");
    if(!propertyId||!UUID.test(propertyId)||!passportId||!UUID.test(passportId)) {
      throw new BulkPreparationIdentityConflictError("The Notion export must contain exact verified_property_id and verified_passport_id UUIDs.");
    }
    if(text(fields,"operatorReviewStatus")!=="Подтверждён"||text(fields,"identityStatus")!=="Сопоставлен") {
      throw new BulkPreparationIdentityConflictError("The Notion object must be confirmed by an operator and marked as identity-matched.");
    }
    const sourceRevision=text(fields,"sourceRevision");
    const reviewedRevision=text(fields,"reviewedSourceRevision");
    if(!sourceRevision||!reviewedRevision||sourceRevision!==reviewedRevision) {
      throw new BulkPreparationIdentityConflictError("The Notion source revision changed after operator review; the object requires re-review.");
    }
    if(!text(fields,"operatorReviewer")||!validReviewDate(text(fields,"operatorReviewedAt"))) {
      throw new BulkPreparationIdentityConflictError("The Notion operator review must include a reviewer and a valid review date.");
    }
    const agencyRelationship=text(fields,"agencyRelationship");
    if(!agencyRelationship||!AUTHORIZED_AGENCY_RELATIONSHIPS.has(agencyRelationship)) {
      throw new BulkPreparationIdentityConflictError("The Notion agency relationship is unknown or requires a separate legal/ownership review.");
    }
    const city=text(fields,"city");
    const district=text(fields,"district");
    return {
      propertyId,
      passportId,
      ...(city?{city}:{}),
      ...(district?{district}:{}),
    };
  }
}
