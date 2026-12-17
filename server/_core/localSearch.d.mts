export const MODEL:string;
export function digest(s:string):string;
export function embed(text:string):number[];
export function relevant(question:string,passage:string):boolean;
export function deniedText(text:string):boolean;
export function conflicts(texts:string[]):string[];
export function rejectAmbiguity<T extends {body:string;sha256:string}>(rows:T[]):T[];
export function passages(text:string):{ordinal:number;text:string;vector:number[]}[];
export function snapshot(topic:string,at?:number):{
  source:string; topic:string; body:string; sha256:string; revision:string; readAt:number;
  authority:'HRB_REPOSITORY_ONLY'; externalVerified:false; purpose:string;
  serviceIds:string[]; ruleIds:string[];tags:string[]; model:string;chunks:ReturnType<typeof passages>
};
