import { AccountRegistry } from "../connections/registry.js";
import { canonicalPayloadHash } from "../approvals/index.js";
import type { PreparationSnapshot } from "../publication/prepare.js";

/** Synthetic offline fixture; never a source of production authorization. */
export function createPreparationFixture(tenantId = "t1"){
 const registry=new AccountRegistry();
 registry.register({tenantId:tenantId,accountBindingId:"a1",brandRef:"b1",provider:"fake",remoteAccountId:"remote",remoteWorkspaceId:null,credentialRef:"secret",revision:1,state:"connected",lastVerifiedAt:"2026-12-13T00:00:00Z"});
 const payload={text:"Approved",locale:"en" as const,channel:"sandbox",visibility:"public" as const,assetRefs:[],altText:null,disclosures:[]};
 const policy={channel:"sandbox",provider:"fake",revision:"p1",maxTextCodePoints:100,maxAssets:0,maxBytesPerAsset:10000,maxWidth:100,maxHeight:100,allowedMime:[],visibility:["public" as const],requireAltText:true,requireSyntheticDisclosure:true};
 const slot={at:"2026-12-14T00:00:00Z",territory:"ES"};
 const s:PreparationSnapshot={tenantId:tenantId,companyRevision:"c1",contentRef:"content1",brandRef:"b1",accountBindingId:"a1",accountRevision:1,payload,assets:[],policy,slot,revocationVersion:1,proposerActorId:"proposer",evaluatedAt:"2026-12-13T00:00:00Z",approval:{approvalId:"approval1",tenantId:tenantId,accountBindingId:"a1",payloadHash:canonicalPayloadHash(payload),rightsHash:canonicalPayloadHash([]),policyHash:canonicalPayloadHash({policy,companyRevision:"c1",brandRef:"b1",contentRef:"content1",accountRevision:1}),slotHash:canonicalPayloadHash(slot),costCeilingCents:0,expectedRevision:1,signerRefs:[{actorId:"human1",kind:"human",signedAt:"2026-12-12T23:59:00Z"}],issuedAt:"2026-12-12T23:59:00Z",expiresAt:"2026-12-13T01:00:00Z",revocationVersion:1}};
 return {registry,s};
}
