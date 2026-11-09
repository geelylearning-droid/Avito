import { COMPETITOR_PHOTO_SCENES, type CompetitorPhotoDescriptor, type CompetitorPhotoScene } from "../../application/competitive-intelligence/competitor-photo-intelligence.js";

interface ResponsesClient {
  responses: { create(input: Record<string, unknown>): Promise<{ output_text?: string }> };
}
export interface CompetitorPhotoInput {
  position:number;
  fileName:string;
  dataUrl:string;
  sha256:string;
}
const INSTRUCTIONS = `Analyze one manually selected photo from a publicly visible real-estate listing gallery.
Classify only what is visibly present. Return JSON with:
scene (one of LIVING_ROOM,KITCHEN,BEDROOM,BATHROOM,FLOORPLAN,BUILDING,ENTRANCE,YARD,VIEW,PARKING,INFRASTRUCTURE,MAP,OTHER),
qualityScore,brightnessScore,clutterScore,informationScore,modelConfidence (all numbers 0..1),
hasTextOverlay,hasWatermark,width,height,visualFeedback.
Use LIVING_ROOM for a living room/main living space, not any generic interior. FLOORPLAN only for an actual floor plan. Distinguish a building exterior from an entrance, yard, parking and view. Do not infer the city, property features, renovation quality or conversion performance. If uncertain use OTHER and a middle confidence. Scores are visual/technical descriptors, never CTR predictions. Width and height are pixels when inferable, otherwise null.`;

function parse(raw:string,input:CompetitorPhotoInput):CompetitorPhotoDescriptor {
 const value=JSON.parse(raw) as Record<string,unknown>;
 const scene=value.scene;
 if(typeof scene!=="string"||!(COMPETITOR_PHOTO_SCENES as readonly string[]).includes(scene))throw new Error("Vision вернул неизвестный тип фотографии");
 const numeric=(key:string):number=>{
  const v=value[key];if(typeof v!=="number"||!Number.isFinite(v)||v<0||v>1)throw new Error("Vision вернул некорректную оценку "+key);return v;
 };
 if(typeof value.hasTextOverlay!=="boolean"||typeof value.hasWatermark!=="boolean")throw new Error("Vision не вернул признаки надписей/водяных знаков");
 const dimension=(key:string):number|null=>value[key]===null||value[key]===undefined?null:
  typeof value[key]==="number"&&Number.isInteger(value[key])&&value[key]>0&&value[key]<=30000?value[key] as number:null;
 return {
  position:input.position,fileName:input.fileName,sha256:input.sha256,scene:scene as CompetitorPhotoScene,
  qualityScore:numeric("qualityScore"),brightnessScore:numeric("brightnessScore"),clutterScore:numeric("clutterScore"),
  informationScore:numeric("informationScore"),modelConfidence:numeric("modelConfidence"),
  hasTextOverlay:value.hasTextOverlay,hasWatermark:value.hasWatermark,width:dimension("width"),height:dimension("height"),
  visualFeedback:typeof value.visualFeedback==="string"?value.visualFeedback.slice(0,1200):"",
 };
}

export class OpenAIVisionCompetitorPhotoAnalyzer {
 constructor(private readonly client:ResponsesClient,private readonly model:string){}
 async analyze(input:CompetitorPhotoInput):Promise<CompetitorPhotoDescriptor>{
  const comma=input.dataUrl.indexOf(",");
  const response=await this.client.responses.create({
   model:this.model,instructions:INSTRUCTIONS,
   input:[{role:"user",content:[
    {type:"input_text",text:"This is gallery position "+input.position+"; original filename: "+input.fileName+". "+INSTRUCTIONS},
    {type:"input_image",image_url:input.dataUrl,detail:"high"}
   ]}],
   text:{format:{type:"json_object"}},max_output_tokens:350,
  });
  if(!response.output_text)throw new Error("Vision не вернул результат для фотографии №"+input.position);
  void comma;
  return parse(response.output_text,input);
 }
}
