import { describe,it,expect } from "vitest";
import { AccountRegistry } from "../connections/registry.js";
import { canonicalPayloadHash } from "../approvals/index.js";
import { preparePublication, type PreparationSnapshot } from "./prepare.js";

function fixture(){
 const registry=new AccountRegistry();
 registry.register({tenantId:"t1",accountBindingId:"a1",brandRef:"b1",provider:"fake",remoteAccountId:"remote",remoteWorkspaceId:null,credentialRef:"secret",revision:1,state:"connected",lastVerifiedAt:"2026-12-13T00:00:00Z"});
 const payload={text:"Approved",locale:"en" as const,channel:"sandbox",visibility:"public" as const,assetRefs:[],altText:null,disclosures:[]};
 const policy={channel:"sandbox",provider:"fake",revision:"p1",maxTextCodePoints:100,maxAssets:0,maxBytesPerAsset:10000,maxWidth:100,maxHeight:100,allowedMime:[],visibility:["public" as const],requireAltText:true,requireSyntheticDisclosure:true};
 const slot={at:"2026-12-14T00:00:00Z",territory:"ES"};
 const s:PreparationSnapshot={tenantId:"t1",companyRevision:"c1",contentRef:"content1",brandRef:"b1",accountBindingId:"a1",accountRevision:1,payload,assets:[],policy,slot,revocationVersion:1,proposerActorId:"proposer",evaluatedAt:"2026-12-13T00:00:00Z",approval:{approvalId:"approval1",tenantId:"t1",accountBindingId:"a1",payloadHash:canonicalPayloadHash(payload),rightsHash:canonicalPayloadHash([]),policyHash:canonicalPayloadHash({policy,companyRevision:"c1",brandRef:"b1",contentRef:"content1",accountRevision:1}),slotHash:canonicalPayloadHash(slot),costCeilingCents:0,expectedRevision:1,signerRefs:[{actorId:"human1",kind:"human",signedAt:"2026-12-12T23:59:00Z"}],issuedAt:"2026-12-12T23:59:00Z",expiresAt:"2026-12-13T01:00:00Z",revocationVersion:1}};
 return {registry,s};
}
describe("publication preparation",()=>{
 it("rejects duplicated and future approval signatures",()=>{
  const {registry,s}=fixture();const signer=s.approval.signerRefs[0]!;
  expect(()=>preparePublication(registry,"t1",{...s,approval:{...s.approval,signerRefs:[signer,signer]}})).toThrow("PREPARE_SIGNER_INVALID");
  expect(()=>preparePublication(registry,"t1",{...s,approval:{...s.approval,signerRefs:[{...signer,signedAt:"2026-12-13T00:01:00Z"}]}})).toThrow("PREPARE_SIGNER_INVALID");
 });
 it("returns reproducible manifest without credentials or publication",()=>{
  const {registry,s}=fixture();const a=preparePublication(registry,"t1",s);
  expect(a).toEqual(preparePublication(registry,"t1",structuredClone(s)));
  expect(a.status).toBe("PREPARED");expect(a.published).toBe(false);expect(JSON.stringify(a)).not.toContain("secret");
 });
 it("rejects foreign tenant, content drift, revoked approval and account",()=>{
  const {registry,s}=fixture();
  expect(()=>preparePublication(registry,"t2",s)).toThrow("TENANT");
  expect(()=>preparePublication(registry,"t1",{...s,payload:{...s.payload,text:"Changed"}})).toThrow("APPROVAL");
  expect(()=>preparePublication(registry,"t1",{...s,revocationVersion:2})).toThrow("REVOKED");
  registry.revoke("t1","a1");expect(()=>preparePublication(registry,"t1",s)).toThrow();
 });
 it("rejects channel policy violations, stale slots and extra input",()=>{
  const {registry,s}=fixture();
  expect(()=>preparePublication(registry,"t1",{...s,payload:{...s.payload,channel:"other"}})).toThrow("CHANNEL");
  expect(()=>preparePublication(registry,"t1",{...s,slot:{...s.slot,at:"2026-12-12T00:00:00Z"}})).toThrow("SLOT_PAST");
  expect(()=>preparePublication(registry,"t1",{...s,credentialRef:"x"})).toThrow();
 });
});
