import assert from "node:assert/strict";
import test from "node:test";
import { selectLearnedFactor } from "../src/application/experiments/learned-factor-selector.js";
import { contextualHypothesisKey } from "../src/application/learning/contextual-hypothesis.js";

const property:any = {
 id:"p",complex:"a",propertyType:"apartment",rooms:2,areaM2:60,priceKopecks:1_000_000_000,
 status:"AVAILABLE",features:[],advantages:[],disadvantages:[],infrastructureFacts:[],
 transportFacts:[],targetAudiences:[],provenance:{},createdAt:"x",updatedAt:"x"
};

test("repeated contextual title evidence can beat default cover", async () => {
 const titleKey=contextualHypothesisKey("IMPRESSION_TO_VIEW","TITLE",property);
 const store:any={getLearningEvidence:async(key:string)=>key===titleKey
  ? {hypothesisKey:key,observations:10,improved:9,worsened:1,unclear:0}
  : undefined};
 const choice=await selectLearnedFactor({
  store,stage:"IMPRESSION_TO_VIEW",property,defaultFactor:"COVER"
 });
 assert.equal(choice.factor,"TITLE");
 assert.equal(choice.source,"CONTEXTUAL");
});

test("weak evidence cannot override safe default", async () => {
 const store:any={getLearningEvidence:async(key:string)=>({
  hypothesisKey:key,observations:3,improved:3,worsened:0,unclear:0
 })};
 const choice=await selectLearnedFactor({
  store,stage:"IMPRESSION_TO_VIEW",property,defaultFactor:"COVER"
 });
 assert.equal(choice.factor,"COVER");
 assert.equal(choice.source,"DEFAULT");
});


test("larger evidence can beat a smaller perfect record", async () => {
 const titleKey=contextualHypothesisKey("IMPRESSION_TO_VIEW","TITLE",property);
 const coverKey=contextualHypothesisKey("IMPRESSION_TO_VIEW","COVER",property);
 const store:any={getLearningEvidence:async(key:string)=>{
   if(key===titleKey) return {hypothesisKey:key,observations:10,improved:9,worsened:1,unclear:0};
   if(key===coverKey) return {hypothesisKey:key,observations:100,improved:70,worsened:30,unclear:0};
   return undefined;
 }};
 const choice=await selectLearnedFactor({store,stage:"IMPRESSION_TO_VIEW",property,defaultFactor:"COVER"});
 assert.equal(choice.factor,"COVER");
});
