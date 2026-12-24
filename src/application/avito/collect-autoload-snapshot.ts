import type {
  AvitoAutoloadItem,
  AvitoAutoloadItemsPage,
  AvitoAutoloadUpload,
} from "../../integrations/avito/read-only-api.js";

export interface AutoloadSnapshotReader {
  autoloadCurrentUpload():Promise<AvitoAutoloadUpload>;
  autoloadCurrentUploadItems(input:{page:number;perPage:number}):Promise<AvitoAutoloadItemsPage>;
}
export interface AutoloadSnapshotWriter {
  recordSnapshot(input:{accountId:number;upload:AvitoAutoloadUpload;items:readonly AvitoAutoloadItem[];capturedAt?:string}):
    Promise<{snapshotId:string;itemsSaved:number}>;
}

/**
 * Collect every page before persisting anything. Pin the collection to one
 * upload ID and re-read current upload after pagination to detect feed rollover.
 */
export async function collectAndPersistAutoloadSnapshot(input:{
  accountId:number;
  upload:AvitoAutoloadUpload;
  reader:AutoloadSnapshotReader;
  writer:AutoloadSnapshotWriter;
  capturedAt?:string;
  pageSize?:number;
}):Promise<{snapshotId:string;itemsSaved:number;pagesRead:number}> {
  if(!Number.isSafeInteger(input.accountId)||input.accountId<=0) throw new Error("Autoload account ID must be a positive safe integer");
  const pageSize=input.pageSize??100;
  if(!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100) throw new Error("Autoload page size must be between 1 and 100");
  const before=await input.reader.autoloadCurrentUpload();
  if(before.uploadId!==input.upload.uploadId) throw new Error("Autoload current upload changed before collection");
  const items:AvitoAutoloadItem[]=[];
  const seen=new Set<string>();
  let expectedPages:number|undefined;
  let expectedTotal:number|undefined;
  for(let page=1;page<=(expectedPages??1);page++){
    const result=await input.reader.autoloadCurrentUploadItems({page,perPage:pageSize});
    if(result.meta.page!==page||result.meta.pages<1||result.meta.pages>500||result.meta.perPage!==pageSize)
      throw new Error("Autoload pagination metadata is inconsistent");
    if(expectedPages===undefined){expectedPages=result.meta.pages;expectedTotal=result.meta.total;}
    if(result.meta.pages!==expectedPages||result.meta.total!==expectedTotal)
      throw new Error("Autoload pagination changed during collection");
    if(result.items.length>pageSize) throw new Error("Autoload page exceeds requested page size");
    for(const item of result.items){
      if(!item.adId.trim()||seen.has(item.adId)) throw new Error("Autoload report contains an empty or duplicate ad ID");
      seen.add(item.adId);items.push(item);
      if(items.length>50000) throw new Error("Autoload report exceeds the 50000-item safety limit");
    }
  }
  if(items.length!==expectedTotal) throw new Error("Autoload report is incomplete: item count does not match pagination total");
  const after=await input.reader.autoloadCurrentUpload();
  if(after.uploadId!==before.uploadId) throw new Error("Autoload current upload changed during collection");
  const saved=await input.writer.recordSnapshot({accountId:input.accountId,upload:after,items,capturedAt:input.capturedAt});
  if(saved.itemsSaved!==items.length) throw new Error("Autoload snapshot writer returned an inconsistent item count");
  return {...saved,pagesRead:expectedPages??0};
}
