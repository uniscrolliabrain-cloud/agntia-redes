import {z} from "zod";
import {OpaqueIdSchema,TimestampSchema} from "../contracts/index.js";
import {AccountRegistry,type AccountBinding} from "../connections/registry.js";
import {readAccountHealth} from "../connections/health.js";
import {preparePublication,PreparationSnapshotSchema} from "../publication/prepare.js";
export interface RedesExecutionContext {tenantId:string;actorId:string;idempotencyKey:string;signal:AbortSignal}
const prepareInput=z.object({contentRef:OpaqueIdSchema,companyRevision:OpaqueIdSchema,accountBindingId:OpaqueIdSchema}).strict();
export type RedesPrepareInput=z.infer<typeof prepareInput>;
const empty=z.object({}).strict();
const accountSchema=z.object({tenantId:OpaqueIdSchema,accountBindingId:OpaqueIdSchema,brandRef:OpaqueIdSchema,provider:OpaqueIdSchema,remoteAccountId:z.string().min(1),remoteWorkspaceId:z.string().nullable(),credentialRef:z.string().min(1),revision:z.number().int().positive(),state:z.enum(["connected","degraded","revoked"]),lastVerifiedAt:TimestampSchema}).strict();
interface Scope {tenantId:string;actorId:string;revision:string}
export interface RedesHealthProjection extends Scope {accounts:readonly AccountBinding[]}
export interface RedesPreparationProjection extends Scope {account:AccountBinding;snapshot:unknown}
export interface RedesPackagePorts {
 resolveHealth(ctx:RedesExecutionContext):Promise<RedesHealthProjection>;
 currentHealth(ctx:RedesExecutionContext,scope:Scope):Promise<boolean>;
 resolvePreparation(ctx:RedesExecutionContext,input:RedesPrepareInput):Promise<RedesPreparationProjection>;
 currentPreparation(ctx:RedesExecutionContext,input:RedesPrepareInput,scope:Scope):Promise<boolean>;
}
const ref={type:"string",pattern:"^[A-Za-z0-9][A-Za-z0-9._:-]*$",maxLength:128};
const refsSchema={type:"object",additionalProperties:false,required:["contentRef","companyRevision","accountBindingId"],properties:{contentRef:ref,companyRevision:ref,accountBindingId:ref}};
function contract(id:string,description:string,inputs:object,outputs:object,risk:"low"|"medium",target:string){
 return {id,version:"1.0.0",name:id,kind:"tool" as const,description,inputs:{schema:inputs},outputs:{schema:outputs},risk,sideEffects:[{kind:"read" as const,target,reversible:true}],idempotency:"idempotent" as const,retryable:false,requiresApproval:false,tags:["social","child-repository"]};
}
function scopeOf(ctx:RedesExecutionContext,p:Scope):Scope{
 if(p.tenantId!==ctx.tenantId||p.actorId!==ctx.actorId||!p.revision.trim())throw Error("REDES_SCOPE_MISMATCH");
 return Object.freeze({tenantId:p.tenantId,actorId:p.actorId,revision:p.revision});
}
function check(ctx:RedesExecutionContext){
 ctx.signal.throwIfAborted();OpaqueIdSchema.parse(ctx.tenantId);OpaqueIdSchema.parse(ctx.actorId);
 if(!ctx.idempotencyKey.trim())throw Error("REDES_CONTEXT_REQUIRED");
}
const healthOutput={type:"array",maxItems:1000,items:{type:"object",additionalProperties:false,required:["accountBindingId","brandRef","provider","remoteAccountId","state","revision","lastVerifiedAt"],properties:{accountBindingId:ref,brandRef:ref,provider:ref,remoteAccountId:{type:"string"},state:{enum:["connected","degraded","revoked"]},revision:{type:"integer",minimum:1},lastVerifiedAt:{type:"string",format:"date-time"}}}};
const hashSchema={type:"string",pattern:"^[a-f0-9]{64}$"};
const positiveInt={type:"integer",minimum:1};
const obj=(properties:Record<string,unknown>)=>({type:"object",additionalProperties:false,required:Object.keys(properties),properties});
const preparationOutput=obj({
 schemaVersion:{const:1},tenantId:ref,companyRevision:ref,contentRef:ref,brandRef:ref,accountBindingId:ref,accountRevision:positiveInt,provider:ref,
 payload:obj({text:{type:"string",maxLength:20000},locale:{enum:["es","en","fr"]},channel:ref,visibility:{enum:["public","unlisted","private"]},assetRefs:{type:"array",maxItems:20,items:ref},altText:{type:["string","null"],maxLength:2000},disclosures:{type:"array",maxItems:20,items:{type:"string",maxLength:200}}}),
 assets:{type:"array",maxItems:20,items:obj({assetRef:ref,digest:hashSchema,mime:{type:"string"},byteSize:positiveInt,width:positiveInt,height:positiveInt})},
 slot:obj({at:{type:"string",format:"date-time"},territory:{type:"string",pattern:"^[A-Z]{2}$"}}),approvalId:ref,payloadHash:hashSchema,rightsHash:hashSchema,policyHash:hashSchema,slotHash:hashSchema,revocationVersion:{type:"integer",minimum:0},status:{const:"PREPARED"},published:{const:false},manifestId:hashSchema
});
/** Host ports must enforce current membership, resource ACL, approved content and
 * authoritative revisions; no default ports, no provider or persistence. */
export function createRedesC8Package(ports:RedesPackagePorts){
 const health="social.account.health",prepare="social.publication.prepare";
 return {
 manifest:{packageName:"agntia-redes",version:"0.1.0",contractVersion:1 as const,origin:"agntia-redes",capabilities:[
 contract(health,"Read authorized local account binding health; no provider probe.",{type:"object",additionalProperties:false},healthOutput,"low","social-account-bindings"),
 contract(prepare,"Prepare approved publication manifest; never publish.",refsSchema,preparationOutput,"medium","redes-approved-projections")]},
 executors:{
 [health]:async(raw:unknown,ctx:RedesExecutionContext)=>{
  empty.parse(raw);check(ctx);const p=await ports.resolveHealth(ctx);check(ctx);const scope=scopeOf(ctx,p);
  const accounts=z.array(accountSchema).max(1000).parse(p.accounts);
  if(accounts.some(a=>a.tenantId!==ctx.tenantId)||new Set(accounts.map(a=>a.accountBindingId)).size!==accounts.length)throw Error("REDES_ACCOUNT_SCOPE");
  if(!await ports.currentHealth(ctx,scope))throw Error("REDES_DENIED");check(ctx);
  const registry=new AccountRegistry();for(const a of accounts)registry.register(a);
  const output=readAccountHealth(registry,ctx.tenantId);
  if(Buffer.byteLength(JSON.stringify(output),"utf8")>512*1024)throw Error("REDES_OUTPUT_BUDGET");
  if(!await ports.currentHealth(ctx,scope))throw Error("REDES_REVOKED");check(ctx);
  return {outcome:"confirmed" as const,output};
 },
 [prepare]:async(raw:unknown,ctx:RedesExecutionContext)=>{
  const input=Object.freeze(prepareInput.parse(raw));check(ctx);
  const p=await ports.resolvePreparation(ctx,input);check(ctx);const scope=scopeOf(ctx,p);
  const account=accountSchema.parse(p.account),snapshot=PreparationSnapshotSchema.parse(p.snapshot);
  if(account.tenantId!==ctx.tenantId||account.accountBindingId!==input.accountBindingId||snapshot.tenantId!==ctx.tenantId||snapshot.accountBindingId!==input.accountBindingId||snapshot.contentRef!==input.contentRef||snapshot.companyRevision!==input.companyRevision)throw Error("REDES_PROJECTION_BINDING");
  // The proposer is a trusted field of the approved projection, not necessarily
  // the professional executing it. The host ACL must authorize both the exact
  // projection and the requesting actor; never override the proposer from input.
  if(!await ports.currentPreparation(ctx,input,scope))throw Error("REDES_DENIED");check(ctx);
  const registry=new AccountRegistry();registry.register(account);
  const output=preparePublication(registry,ctx.tenantId,snapshot);
  if(Buffer.byteLength(JSON.stringify(output),"utf8")>512*1024)throw Error("REDES_OUTPUT_BUDGET");
  if(!await ports.currentPreparation(ctx,input,scope))throw Error("REDES_REVOKED");check(ctx);
  return {outcome:"confirmed" as const,output};
 }}};
}
