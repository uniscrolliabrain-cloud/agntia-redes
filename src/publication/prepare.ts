import { z } from "zod";
import { ApprovalBindingSchema, canonicalPayloadHash, verifyApproval } from "../approvals/index.js";
import { OpaqueIdSchema, TimestampSchema } from "../contracts/index.js";
import { AssetRightsSchema, evaluateRights } from "../domain/rights.js";
import { MAX_ASSET_BYTES } from "../media/index.js";
import type { AccountRegistry } from "../connections/registry.js";

const hash = z.string().regex(/^[a-f0-9]{64}$/);
const mime = z.enum(["image/png","image/jpeg","image/gif","image/webp","video/mp4","video/webm"]);
const payloadSchema = z.object({
 text:z.string().max(20000), locale:z.enum(["es","en","fr"]), channel:OpaqueIdSchema,
 visibility:z.enum(["public","unlisted","private"]), assetRefs:z.array(OpaqueIdSchema).max(20),
 altText:z.string().max(2000).nullable(), disclosures:z.array(z.string().min(1).max(200)).max(20),
}).strict();
const assetSchema=z.object({
 assetRef:OpaqueIdSchema, tenantId:OpaqueIdSchema, digest:hash, mime, byteSize:z.number().int().positive().max(MAX_ASSET_BYTES),
 width:z.number().int().positive().max(16384), height:z.number().int().positive().max(16384),
 hasMusic:z.boolean(), depictsPerson:z.boolean(), isDerivative:z.boolean(), rights:AssetRightsSchema,
}).strict();
/** Rules are a versioned, host-authorized snapshot, not claimed provider support. */
export const PreparationPolicySchema=z.object({
 channel:OpaqueIdSchema, provider:OpaqueIdSchema, revision:OpaqueIdSchema,
 maxTextCodePoints:z.number().int().positive().max(20000), maxAssets:z.number().int().min(0).max(20),
 maxBytesPerAsset:z.number().int().positive().max(MAX_ASSET_BYTES),
 maxWidth:z.number().int().positive().max(16384), maxHeight:z.number().int().positive().max(16384),
 allowedMime:z.array(mime).max(6), visibility:z.array(z.enum(["public","unlisted","private"])).min(1),
 requireAltText:z.boolean(), requireSyntheticDisclosure:z.boolean(),
}).strict();
export const PreparationSnapshotSchema=z.object({
 tenantId:OpaqueIdSchema, companyRevision:OpaqueIdSchema, contentRef:OpaqueIdSchema,
 brandRef:OpaqueIdSchema, accountBindingId:OpaqueIdSchema, accountRevision:z.number().int().positive(),
 payload:payloadSchema, assets:z.array(assetSchema).max(20), policy:PreparationPolicySchema,
 slot:z.object({at:TimestampSchema,territory:z.string().regex(/^[A-Z]{2}$/)}).strict(),
 approval:ApprovalBindingSchema, revocationVersion:z.number().int().nonnegative(),
 proposerActorId:OpaqueIdSchema, evaluatedAt:TimestampSchema,
}).strict();
export type PreparationSnapshot=z.infer<typeof PreparationSnapshotSchema>;

/** Only invoke with server-resolved, authorized immutable snapshots. Media facts
 * must originate in the host's validated asset store, never model assertions.
 * No provider, network, budget reservation, clock read or write occurs here. */
export function preparePublication(registry:AccountRegistry, trustedTenantId:string, raw:unknown) {
 const s=PreparationSnapshotSchema.parse(raw);
 if(s.tenantId!==trustedTenantId) throw Error("PREPARE_TENANT_MISMATCH");
 const account=registry.assertActive(trustedTenantId,s.accountBindingId);
 if(account.brandRef!==s.brandRef || account.revision!==s.accountRevision || account.provider!==s.policy.provider) throw Error("PREPARE_ACCOUNT_MISMATCH");
 const p=s.payload, policy=s.policy;
 if(p.channel!==policy.channel || !policy.visibility.includes(p.visibility)) throw Error("PREPARE_CHANNEL");
 if(Array.from(p.text).length>policy.maxTextCodePoints || (!p.text.trim() && !p.assetRefs.length)) throw Error("PREPARE_TEXT");
 if(p.assetRefs.length>policy.maxAssets || new Set(p.assetRefs).size!==p.assetRefs.length || s.assets.length!==p.assetRefs.length) throw Error("PREPARE_ASSETS");
 if(new Set(s.assets.map(a=>a.assetRef)).size!==s.assets.length) throw Error("PREPARE_ASSETS");
 if(policy.requireAltText && p.assetRefs.length && !p.altText?.trim()) throw Error("PREPARE_ALT_TEXT");
 const now=new Date(s.evaluatedAt), scheduled=new Date(s.slot.at);
 if(!Number.isFinite(now.getTime())||!Number.isFinite(scheduled.getTime())) throw Error("PREPARE_TIME_INVALID");
 if(scheduled.getTime()<now.getTime()) throw Error("PREPARE_SLOT_PAST");
 // A human approval must represent an actual signing event, not a future
 // signature or a repeated reference. The host still verifies provenance.
 const issued=Date.parse(s.approval.issuedAt),expires=Date.parse(s.approval.expiresAt);
 if(!Number.isFinite(issued)||!Number.isFinite(expires)||issued>now.getTime()||expires<=issued) throw Error("PREPARE_APPROVAL_TIME");
 const signers=s.approval.signerRefs;
 if(new Set(signers.map(x=>x.actorId)).size!==signers.length||signers.some(x=>!Number.isFinite(Date.parse(x.signedAt))||Date.parse(x.signedAt)>now.getTime()||Date.parse(x.signedAt)>Date.parse(s.approval.issuedAt))) throw Error("PREPARE_SIGNER_INVALID");
 const ordered=p.assetRefs.map(ref=>{
  const a=s.assets.find(x=>x.assetRef===ref);
  if(!a || a.tenantId!==trustedTenantId || a.rights.tenantId!==trustedTenantId || a.rights.assetRef!==ref) throw Error("PREPARE_ASSET_SCOPE");
  if(!policy.allowedMime.includes(a.mime)||a.byteSize>policy.maxBytesPerAsset||a.width>policy.maxWidth||a.height>policy.maxHeight) throw Error("PREPARE_MEDIA_LIMIT");
  const from=Date.parse(a.rights.validFrom),until=a.rights.validUntil===null?null:Date.parse(a.rights.validUntil);
  if(!Number.isFinite(from)||(until!==null&&(!Number.isFinite(until)||until<=from))) throw Error("PREPARE_RIGHTS_TIME");
  const rights=evaluateRights({rights:a.rights,now:scheduled,territory:s.slot.territory,paidPromotion:true,hasMusic:a.hasMusic,depictsPerson:a.depictsPerson,isDerivative:a.isDerivative});
  if(!rights.allowed) throw Error("PREPARE_RIGHTS:"+rights.reasons.join(","));
  if(policy.requireSyntheticDisclosure && a.rights.syntheticMedia && !p.disclosures.includes("synthetic-media")) throw Error("PREPARE_DISCLOSURE");
  return a;
 });
 const payloadHash=canonicalPayloadHash(p), rightsHash=canonicalPayloadHash(ordered), policyHash=canonicalPayloadHash({policy,companyRevision:s.companyRevision,brandRef:s.brandRef,contentRef:s.contentRef,accountRevision:s.accountRevision}), slotHash=canonicalPayloadHash(s.slot);
 const decision=verifyApproval(s.approval,{tenantId:trustedTenantId,accountBindingId:s.accountBindingId,payloadHash,rightsHash,policyHash,slotHash,costCents:0,expectedRevision:s.accountRevision,now,revocationVersion:s.revocationVersion,proposerActorId:s.proposerActorId});
 if(!decision.ok) throw Error("PREPARE_APPROVAL:"+decision.code);
 const manifest={schemaVersion:1 as const,tenantId:trustedTenantId,companyRevision:s.companyRevision,contentRef:s.contentRef,brandRef:s.brandRef,accountBindingId:s.accountBindingId,accountRevision:s.accountRevision,provider:account.provider,payload:p,assets:ordered.map(a=>({assetRef:a.assetRef,digest:a.digest,mime:a.mime,byteSize:a.byteSize,width:a.width,height:a.height})),slot:s.slot,approvalId:s.approval.approvalId,payloadHash,rightsHash,policyHash,slotHash,revocationVersion:s.revocationVersion,status:"PREPARED" as const,published:false as const};
 return {...manifest,manifestId:canonicalPayloadHash(manifest)};
}
