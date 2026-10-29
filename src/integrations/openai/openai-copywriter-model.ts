import type { CopyVariant, CopywriterModel } from "../../application/content/ai-copywriter.js";

interface ResponsesResult { output_text?: string }
export class OpenAICopywriterModel implements CopywriterModel {
  constructor(private readonly apiKey:string, private readonly model:string, private readonly timeoutMs=30000) {}
  async generate(input:{allowedFacts:Readonly<Record<string,string|number>>;audience?:string;maxTitleLength:number;requiredAngles:CopyVariant["angle"][]}):Promise<CopyVariant[]> {
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),this.timeoutMs);
    try {
      const response = await fetch("https://api.openai.com/v1/responses",{
        method:"POST",signal:controller.signal,
        headers:{"Authorization":"Bearer "+this.apiKey,"Content-Type":"application/json"},
        body:JSON.stringify({model:this.model,instructions:"Write Russian Avito apartment listing copy. Use ONLY supplied facts. Never infer or invent amenities, views, infrastructure, legal status, discounts, or investment returns. Return JSON object {variants:[{angle,title,description,usedFactKeys}]}. Each usedFactKeys item must be an exact key from allowedFacts. Keep title within maxTitleLength characters. Make variants meaningfully distinct, factual, clear and not spammy.",input:JSON.stringify(input),text:{format:{type:"json_object"}},max_output_tokens:1800})
      });
      if(!response.ok) throw new Error("OpenAI copywriter HTTP "+response.status);
      const data=await response.json() as ResponsesResult;
      if(!data.output_text) throw new Error("OpenAI copywriter returned empty output");
      const parsed=JSON.parse(data.output_text) as {variants?:unknown};
      if(!Array.isArray(parsed.variants)) throw new Error("Invalid copywriter response");
      const variants:CopyVariant[]=[];
      for(const item of parsed.variants) {
        if(!item || typeof item!=="object") continue;
        const v=item as Record<string,unknown>;
        if(!["FACT_FIRST","LIFESTYLE","INVESTMENT"].includes(String(v.angle)) || typeof v.title!=="string" || typeof v.description!=="string" || !Array.isArray(v.usedFactKeys) || !v.usedFactKeys.every(k=>typeof k==="string")) continue;
        if(v.title.length>input.maxTitleLength || v.title.trim().length===0 || v.description.trim().length===0) continue;
        if(v.usedFactKeys.some(k=>!(k in input.allowedFacts))) continue;
        variants.push({angle:v.angle as CopyVariant["angle"],title:v.title.trim(),description:v.description.trim(),usedFactKeys:v.usedFactKeys as string[]});
      }
      if(!variants.length) throw new Error("No grounded copy variants passed validation");
      return variants;
    } finally { clearTimeout(timer); }
  }
}
