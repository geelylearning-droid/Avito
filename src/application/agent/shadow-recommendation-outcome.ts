import type { DecisionOutcome } from "../learning/outcome-evaluator.js";
import type { ShadowRecommendationState } from "./shadow-recommendation-lifecycle.js";

export interface ShadowRecommendationAssessment {
  decisionId:string;
  applied:boolean;
  measurable:boolean;
  verdict:DecisionOutcome["verdict"]|"NOT_APPLIED"|"PENDING";
  causalClaimAllowed:false;
  learningEligible:false;
  note:string;
}
export function assessShadowRecommendation(input:{decisionId:string;state:ShadowRecommendationState;outcome?:DecisionOutcome}):ShadowRecommendationAssessment{
 const base={decisionId:input.decisionId,causalClaimAllowed:false as const,learningEligible:false as const};
 if(input.state.disposition==="REJECTED"||input.state.disposition==="EXPIRED")return{...base,applied:false,measurable:false,verdict:"NOT_APPLIED",note:"Recommendation was not applied; outcome must not be attributed to the agent."};
 if(input.state.disposition==="PROPOSED"||input.state.disposition==="ACCEPTED")return{...base,applied:input.state.disposition==="ACCEPTED",measurable:false,verdict:"PENDING",note:"Recommendation has no completed measurement window."};
 if(!input.outcome)return{...base,applied:true,measurable:true,verdict:"PENDING",note:"Measurement started but no outcome has been recorded yet."};
 if(input.outcome.decisionId!==input.decisionId)throw new Error("Outcome belongs to another decision");
 return{...base,applied:true,measurable:true,verdict:input.outcome.verdict,note:"Observed before/after outcome is descriptive only unless a separate controlled experiment establishes causality."};
}
