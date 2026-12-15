/**
 * Registro de cuentas conectadas (RDS-C07).
 * `credentialRef` es una referencia opaca: nunca se devuelve al navegador ni al modelo.
 */

export type AccountState = "connected" | "degraded" | "revoked";

export interface AccountBinding {
  readonly accountBindingId: string;
  readonly tenantId: string;
  readonly brandRef: string;
  readonly provider: string;
  readonly remoteAccountId: string;
  readonly remoteWorkspaceId: string | null;
  readonly credentialRef: string;
  readonly revision: number;
  readonly state: AccountState;
  readonly lastVerifiedAt: string;
}

export type AccountRegistryErrorCode = "ACCOUNT_NOT_FOUND" | "ACCOUNT_REVOKED" | "ACCOUNT_DEGRADED";

export class AccountRegistryError extends Error {
  readonly code: AccountRegistryErrorCode;

  constructor(code: AccountRegistryErrorCode, message: string) {
    super(message);
    this.name = "AccountRegistryError";
    this.code = code;
  }
}

export interface PublicAccountBinding {
  readonly accountBindingId: string;
  readonly brandRef: string;
  readonly provider: string;
  readonly remoteAccountId: string;
  readonly state: AccountState;
  readonly revision: number;
  readonly lastVerifiedAt: string;
}

export class AccountRegistry {
  private readonly bindings = new Map<string, AccountBinding>();

  // A pair of opaque identifiers must never alias another tenant/account pair.
  private key(tenantId: string, accountBindingId: string): string {
    return JSON.stringify([tenantId, accountBindingId]);
  }

  register(binding: AccountBinding): AccountBinding {
    const snapshot = Object.freeze({ ...binding });
    this.bindings.set(this.key(binding.tenantId, binding.accountBindingId), snapshot);
    return snapshot;
  }

  markDegraded(tenantId: string, accountBindingId: string): void {
    const binding = this.get(tenantId, accountBindingId);
    this.bindings.set(this.key(tenantId, accountBindingId), Object.freeze({ ...binding, state: "degraded" }));
  }

  revoke(tenantId: string, accountBindingId: string): void {
    const binding = this.get(tenantId, accountBindingId);
    this.bindings.set(this.key(tenantId, accountBindingId), Object.freeze({ ...binding, state: "revoked" }));
  }

  /** Un intento sobre una cuenta revogada falla cerrado, no cae a otra cuenta. */
  assertActive(tenantId: string, accountBindingId: string): AccountBinding {
    const binding = this.get(tenantId, accountBindingId);
    if (binding.state === "revoked") {
      throw new AccountRegistryError("ACCOUNT_REVOKED", "cuenta revocada");
    }
    if (binding.state === "degraded") {
      throw new AccountRegistryError("ACCOUNT_DEGRADED", "cuenta degradada: requiere reconexión");
    }
    return binding;
  }

  listForTenant(tenantId: string): AccountBinding[] {
    return [...this.bindings.values()].filter((binding) => binding.tenantId === tenantId);
  }

  private get(tenantId: string, accountBindingId: string): AccountBinding {
    const binding = this.bindings.get(this.key(tenantId, accountBindingId));
    if (binding === undefined) {
      // No se distingue "ajeno" de "inexistente".
      throw new AccountRegistryError("ACCOUNT_NOT_FOUND", "cuenta no encontrada");
    }
    return binding;
  }
}

export function toPublicBinding(binding: AccountBinding): PublicAccountBinding {
  return {
    accountBindingId: binding.accountBindingId,
    brandRef: binding.brandRef,
    provider: binding.provider,
    remoteAccountId: binding.remoteAccountId,
    state: binding.state,
    revision: binding.revision,
    lastVerifiedAt: binding.lastVerifiedAt,
  };
}
