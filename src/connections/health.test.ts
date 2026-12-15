import {describe,it,expect} from "vitest";
import {AccountRegistry,type AccountBinding} from "./registry.js";
import {readAccountHealth} from "./health.js";
const binding=(tenantId:string,accountBindingId:string):AccountBinding=>({tenantId,accountBindingId,brandRef:"brand",provider:"fake",remoteAccountId:"remote",remoteWorkspaceId:null,credentialRef:"private-ref",revision:1,state:"connected",lastVerifiedAt:"2026-12-13T00:00:00Z"});
describe("account health projection",()=>{
 it("sorts and isolates accounts, excluding credential references",()=>{
  const registry=new AccountRegistry();
  registry.register(binding("a","z"));registry.register(binding("a","b"));registry.register(binding("other","b"));
  const rows=readAccountHealth(registry,"a");
  expect(rows.map(r=>r.accountBindingId)).toEqual(["b","z"]);
  expect(JSON.stringify(rows)).not.toContain("private-ref");
  registry.revoke("a","b");
  expect(readAccountHealth(registry,"a")[0]?.state).toBe("revoked");
  expect(readAccountHealth(registry,"other")[0]?.state).toBe("connected");
 });
 it("does not alias compound keys or retain mutable input",()=>{
  const registry=new AccountRegistry();
  const raw={...binding("a/b","c")};
  registry.register(raw);registry.register(binding("a","b/c"));
  raw.credentialRef="changed";
  expect(registry.assertActive("a/b","c").credentialRef).toBe("private-ref");
  registry.revoke("a","b/c");
  expect(registry.assertActive("a/b","c").state).toBe("connected");
 });
});
