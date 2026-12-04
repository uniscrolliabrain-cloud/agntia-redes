import {z} from "zod";
import {PUBLICATION_STATES} from "../runtime/fsm.js";
const ref=z.string().trim().min(1).max(256);
const hash=z.string().regex(/^[a-f0-9]{64}$/);
export const editorialCalendarSchema=z.object({campaignRef:ref,brandRevisionRef:ref,entries:z.array(z.object({id:ref,accountBindingRef:ref,contentRef:ref,payloadHash:hash,plannedAt:z.string().datetime({offset:true}),objectiveRef:ref,assetRefs:z.array(ref).max(100)}).strict()).max(1000)}).strict();
export function prepareEditorialCalendar(raw:unknown){
 const x=editorialCalendarSchema.parse(raw);
 if(new Set(x.entries.map(e=>e.id)).size!==x.entries.length)throw Error("DUPLICATE_ENTRY");
 const slots=new Set<string>(),collisions:string[]=[];
 for(const e of x.entries){const k=JSON.stringify([e.accountBindingRef,Date.parse(e.plannedAt)]);if(slots.has(k))collisions.push(e.id);slots.add(k);}
 return {...x,entries:[...x.entries].sort((a,b)=>Date.parse(a.plannedAt)-Date.parse(b.plannedAt)),collisions,state:collisions.length||!x.entries.length?"review_blocked":"review_required",authorizesScheduling:false as const};
}
export const socialPresentationSchema=z.object({intentRef:ref,accountBindingRef:ref,payloadHash:hash,state:z.enum(PUBLICATION_STATES),evidence:z.object({kind:z.enum(["provider_acceptance","remote_publication","execution_start"]),ref:ref,intentRef:ref,accountBindingRef:ref,payloadHash:hash}).strict().optional()}).strict();
export function describeSocialPublication(raw:unknown){
 const x=socialPresentationSchema.parse(raw),e=x.evidence;
 const bound=!!e&&e.intentRef===x.intentRef&&e.accountBindingRef===x.accountBindingRef&&e.payloadHash===x.payloadHash;
 const published=bound&&x.state==="PUBLISHED_CONFIRMED"&&e?.kind==="remote_publication";
 const accepted=bound&&x.state==="PROVIDER_ACCEPTED"&&e?.kind==="provider_acceptance";
 const executing=bound&&x.state==="EXECUTING"&&e?.kind==="execution_start";
 const blocked=["PUBLISHED_CONFIRMED","PROVIDER_ACCEPTED","EXECUTING","OUTCOME_UNKNOWN","RECONCILIATION_REQUIRED","PARTIAL_SUCCESS","BLOCKED","PROVIDER_REJECTED","FAILED_BEFORE_SEND","REMOTE_DELETED"].includes(x.state);
 return {intentRef:x.intentRef,recordedState:x.state,claim:published?"published":accepted?"accepted":executing?"executing":"unconfirmed",phase:published?"result_explanation":executing?"execution_update":accepted?"explanation":blocked?"blocked_explanation":"explanation",authorizesEffect:false as const};
}
