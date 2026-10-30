export interface DecisionQualityRecord {
 disposition:"PROPOSED"|"ACCEPTED"|"REJECTED"|"EXPIRED"|"MEASURING"|"EVALUATED";
 verdict?:"IMPROVED"|"WORSENED"|"NO_CLEAR_CHANGE"|"INSUFFICIENT_DATA";
 causalClaimAllowed?:boolean;
 learningEligible?:boolean;
}
export interface DecisionQualityScorecard {
 total:number; proposed:number; accepted:number; rejected:number; expired:number; measuring:number; evaluated:number;
 outcomes:{improved:number;worsened:number;unclear:number;insufficient:number};
 acceptanceRate?:number; evaluationRate?:number; observedImprovementRate?:number;
 causalValidated:number; learningEligible:number;
  adoption:{acceptedEver:number;notApplied:number;pending:number};
 qualityStatus:"NO_DATA"|"COLLECTING"|"MEASURABLE";
 limitations:string[];
}
export function buildDecisionQualityScorecard(records:readonly DecisionQualityRecord[]):DecisionQualityScorecard{
 const count=(d:DecisionQualityRecord["disposition"])=>records.filter(x=>x.disposition===d).length;
 const total=records.length,accepted=count("ACCEPTED"),measuring=count("MEASURING"),evaluated=count("EVALUATED");
 const outcomes={improved:records.filter(x=>x.verdict==="IMPROVED").length,worsened:records.filter(x=>x.verdict==="WORSENED").length,unclear:records.filter(x=>x.verdict==="NO_CLEAR_CHANGE").length,insufficient:records.filter(x=>x.verdict==="INSUFFICIENT_DATA").length};
 const acceptedEver=accepted+measuring+evaluated;
 const conclusive=outcomes.improved+outcomes.worsened+outcomes.unclear;
 const limitations:string[]=[];
 if(total===0)limitations.push("no_recommendations");
 if(evaluated===0&&total>0)limitations.push("no_evaluated_recommendations");
 if(records.some(x=>x.verdict&&x.causalClaimAllowed!==true))limitations.push("before_after_outcomes_are_not_causal");
 return{total,proposed:count("PROPOSED"),accepted,rejected:count("REJECTED"),expired:count("EXPIRED"),measuring,evaluated,outcomes,adoption:{acceptedEver,notApplied:count("REJECTED")+count("EXPIRED"),pending:count("PROPOSED")+accepted+measuring},...(total?{acceptanceRate:acceptedEver/total}:{}),...(acceptedEver?{evaluationRate:evaluated/acceptedEver}:{}),...(conclusive?{observedImprovementRate:outcomes.improved/conclusive}:{}),causalValidated:records.filter(x=>x.causalClaimAllowed===true).length,learningEligible:records.filter(x=>x.learningEligible===true).length,qualityStatus:total===0?"NO_DATA":evaluated===0?"COLLECTING":"MEASURABLE",limitations};
}
