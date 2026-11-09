import test from "node:test";
import assert from "node:assert/strict";
import { OpenAIVisionCompetitorPhotoAnalyzer } from "../src/integrations/openai/openai-vision-competitor-photo-analyzer.js";

const response={scene:"LIVING_ROOM",qualityScore:0.91,brightnessScore:0.8,clutterScore:0.15,informationScore:0.88,
 modelConfidence:0.93,hasTextOverlay:false,hasWatermark:false,width:1600,height:1200,visualFeedback:"Светлая общая комната."};

test("classifies a competitor gallery image and preserves its position and fingerprint",async()=>{
 let captured:Record<string,unknown>|undefined;
 const analyzer=new OpenAIVisionCompetitorPhotoAnalyzer({responses:{create:async input=>{captured=input;return{output_text:JSON.stringify(response)};}}},"test-model");
 const result=await analyzer.analyze({position:3,fileName:"03-living.jpg",dataUrl:"data:image/jpeg;base64,AAAA",sha256:"a".repeat(64)});
 assert.equal(result.position,3);assert.equal(result.scene,"LIVING_ROOM");assert.equal(result.sha256,"a".repeat(64));
 assert.equal(result.width,1600);assert.equal(result.hasWatermark,false);assert.equal(captured?.model,"test-model");
});

test("rejects an unknown scene or out-of-range visual score",async()=>{
 const badScene=new OpenAIVisionCompetitorPhotoAnalyzer({responses:{create:async()=>({output_text:JSON.stringify({...response,scene:"PENTHOUSE"})})}},"test");
 await assert.rejects(()=>badScene.analyze({position:1,fileName:"x.jpg",dataUrl:"data:image/jpeg;base64,AAAA",sha256:"b".repeat(64)}),/неизвестный тип/);
 const badScore=new OpenAIVisionCompetitorPhotoAnalyzer({responses:{create:async()=>({output_text:JSON.stringify({...response,qualityScore:1.4})})}},"test");
 await assert.rejects(()=>badScore.analyze({position:1,fileName:"x.jpg",dataUrl:"data:image/jpeg;base64,AAAA",sha256:"b".repeat(64)}),/некорректную оценку/);
});
