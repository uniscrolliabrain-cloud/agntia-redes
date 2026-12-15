import { AccountRegistry, toPublicBinding, type PublicAccountBinding } from "./registry.js";

/** Local snapshot only; no provider contact, credential access or permission grant.
 * The host must authorize the account scope before calling this function. */
export function readAccountHealth(registry: AccountRegistry, tenantId: string): PublicAccountBinding[] {
  if (!tenantId.trim()) throw Error("SOCIAL_TENANT_REQUIRED");
  return registry.listForTenant(tenantId).map(toPublicBinding)
    .sort((a, b) => a.accountBindingId < b.accountBindingId ? -1 : a.accountBindingId > b.accountBindingId ? 1 : 0);
}
