export type ShadowDisposition="PROPOSED"|"ACCEPTED"|"REJECTED"|"EXPIRED"|"MEASURING"|"EVALUATED";
export interface ShadowRecommendationState {disposition:ShadowDisposition;actor?:string;reason?:string;decidedAt?:string;measurementStartedAt?:string;evaluatedAt?:string}
export function transitionShadowRecommendation(state:ShadowRecommendationState,next:ShadowDisposition,input:{actor?:string;reason?:string;at:string}):ShadowRecommendationState{
 const allowed:Record<ShadowDisposition,readonly ShadowDisposition[]>={PROPOSED:["ACCEPTED","REJECTED","EXPIRED"],ACCEPTED:["MEASURING","EXPIRED"],REJECTED:[],EXPIRED:[],MEASURING:["EVALUATED"],EVALUATED:[]};
 if(!allowed[state.disposition].includes(next))throw new Error(`Invalid shadow recommendation transition: ${state.disposition} -> ${next}`);
 if(!Number.isFinite(Date.parse(input.at)))throw new Error("Invalid shadow recommendation transition time");
 if((next==="ACCEPTED"||next==="REJECTED")&&!input.actor)throw new Error("Actor is required for human disposition");
 if(next==="REJECTED"&&!input.reason)throw new Error("Reason is required for rejection");
 return{...state,disposition:next,...(input.actor?{actor:input.actor}:{}),...(input.reason?{reason:input.reason}:{}),...(next==="ACCEPTED"||next==="REJECTED"?{decidedAt:input.at}:{}),...(next==="MEASURING"?{measurementStartedAt:input.at}:{}),...(next==="EVALUATED"?{evaluatedAt:input.at}:{})};
}
