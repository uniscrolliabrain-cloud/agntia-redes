import {describe,it,expect} from "vitest";
import {createRedesC8Package,type RedesPackagePorts,type RedesExecutionContext} from "./package.js";
import {createPreparationFixture} from "../verticals/preparation-fixture.js";
const input={contentRef:"content1",companyRevision:"c1",accountBindingId:"a1"};
const ctx=(signal=new AbortController().signal):RedesExecutionContext=>({tenantId:"t1",actorId:"proposer",idempotencyKey:"key-0001",signal});
function fixture(){
 const {registry,s}=createPreparationFixture();
 const scope={tenantId:"t1",actorId:"proposer",revision:"r1"};
 const ports:RedesPackagePorts={
  resolveHealth:async()=>({...scope,accounts:registry.listForTenant("t1")}),
  currentHealth:async()=>true,
  resolvePreparation:async()=>({...scope,account:registry.assertActive("t1","a1"),snapshot:s}),
  currentPreparation:async()=>true,
 };
 return {ports,s,registry};
}
describe("unified C8 package",()=>{
 it("declares exactly both implemented executors and returns local confirmed preparation only",async()=>{
  const {ports}=fixture(),pkg=createRedesC8Package(ports);
  expect(pkg.manifest.capabilities.map(c=>c.id).sort()).toEqual(Object.keys(pkg.executors).sort());
  const health=await pkg.executors["social.account.health"]({},ctx());
  expect(health.outcome).toBe("confirmed");expect(JSON.stringify(health)).not.toContain("credentialRef");
  const out=await pkg.executors["social.publication.prepare"](input,ctx());
  expect(out.output.status).toBe("PREPARED");expect(out.output.published).toBe(false);
  expect(out).toEqual(await pkg.executors["social.publication.prepare"](input,ctx()));
 });
 it("rejects foreign account, unknown input, and revoked projection",async()=>{
  const {ports,registry}=fixture();
  const account=registry.assertActive("t1","a1");
  const pkg=createRedesC8Package({...ports,resolveHealth:async()=>({tenantId:"t1",actorId:"proposer",revision:"r1",accounts:[{...account,tenantId:"t2"}]})});
  await expect(pkg.executors["social.account.health"]({},ctx())).rejects.toThrow("REDES_ACCOUNT_SCOPE");
  await expect(pkg.executors["social.publication.prepare"]({...input,tenantId:"t1"},ctx())).rejects.toThrow();
  let calls=0;
  const revoked=createRedesC8Package({...ports,currentPreparation:async()=>++calls===1});
  await expect(revoked.executors["social.publication.prepare"](input,ctx())).rejects.toThrow("REDES_REVOKED");
 });
 it("does not resolve projections after cancellation",async()=>{
  const {ports}=fixture();const controller=new AbortController();controller.abort();let calls=0;
  const pkg=createRedesC8Package({...ports,resolveHealth:async(c)=>{calls++;return ports.resolveHealth(c);}});
  await expect(pkg.executors["social.account.health"]({},ctx(controller.signal))).rejects.toThrow();
  expect(calls).toBe(0);
 });
});
