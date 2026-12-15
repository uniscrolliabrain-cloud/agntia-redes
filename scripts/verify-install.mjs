#!/usr/bin/env node
/**
 * Smoke de instalación limpia (parcial para RDS-C41-G01, no cierra el gate).
 *
 * Compila, empaqueta con `npm pack`, instala el tarball en un directorio
 * temporal FUERA del checkout e importa `agntia-redes` desde allí. Comprueba
 * que el paquete publicado no arrastra `src/`, `tests/` ni `apps/` y que las
 * dos verticales se ejecutan con el artefacto instalado.
 */
import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, rm, writeFile, readFile, mkdir, copyFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

function run(command, args, cwd) {
  return execFileSync(command, args, {
    cwd,
    encoding: "utf8",
    env: process.env,
    stdio: ["ignore", "pipe", "inherit"],
  });
}

function runInherit(command, args, cwd) {
  execFileSync(command, args, { cwd, env: process.env, stdio: "inherit" });
}

const packDir = await mkdtemp(join(tmpdir(), "redes-pack-"));
const consumerDir = await mkdtemp(join(tmpdir(), "redes-consumer-"));

try {
  console.log("1/5 build");
  runInherit("npm", ["run", "build"], root);

  console.log("2/5 pack");
  const packed = JSON.parse(run("npm", ["pack", "--json", "--pack-destination", packDir], root));
  const entry = packed[0];
  if (entry === undefined) throw new Error("npm pack no devolvió artefacto");
  const tarball = join(packDir, entry.filename);
  const artifactDigest = createHash("sha256").update(await readFile(tarball)).digest("hex");

  console.log("3/5 consumidor aislado");
  await writeFile(
    join(consumerDir, "package.json"),
    `${JSON.stringify({ name: "redes-install-check", private: true, type: "module" }, null, 2)}\n`,
  );
  runInherit(
    "npm",
    ["install", tarball, "--no-audit", "--no-fund", "--prefer-offline", "--loglevel=error"],
    consumerDir,
  );

  await writeFile(
    join(consumerDir, "consumer.mjs"),
    `import {
  createApp,
  deriveHostPrincipal,
  runPublicationVertical,
  runReconciliationVertical,
  createRedesC8Package,
  createPreparationFixture,
} from "agntia-redes";
import {createHash} from "node:crypto";

const principal = deriveHostPrincipal(
  {
    tenantId: "tenant-install",
    actorId: "actor-install",
    actorKind: "human",
    capabilities: ["social.account.health"],
    requestId: "req-install",
  },
  { membershipCapabilities: ["social.account.health"], audience: "agente" },
);

const publication = await runPublicationVertical();
const reconciliation = await runReconciliationVertical();

const {registry,s}=createPreparationFixture("tenant-install");
const ctx={tenantId:"tenant-install",actorId:"proposer",idempotencyKey:"install-smoke",signal:new AbortController().signal};
const scope={tenantId:ctx.tenantId,actorId:ctx.actorId,revision:"fixture-r1"};
const pkg=createRedesC8Package({
 resolveHealth:async()=>({...scope,accounts:registry.listForTenant(ctx.tenantId)}),
 currentHealth:async()=>true,
 resolvePreparation:async()=>({...scope,account:registry.assertActive(ctx.tenantId,"a1"),snapshot:s}),
 currentPreparation:async()=>true,
});
// Match the parent C8 schema defaults and canonical key ordering. Parent
// loader must independently validate this candidate pin before installation.
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==="object"?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,canonical(x)])):v;
const normalized={...pkg.manifest,capabilities:pkg.manifest.capabilities.map(c=>({preconditions:[],permissions:[],cost:{},compensatable:false,...c}))};
const pinDigest=v=>createHash("sha256").update(JSON.stringify(canonical(v))).digest("hex");
const ids=pkg.manifest.capabilities.map(c=>c.id).sort();
const health=await pkg.executors["social.account.health"]({},ctx);
const prepared=await pkg.executors["social.publication.prepare"]({contentRef:s.contentRef,companyRevision:s.companyRevision,accountBindingId:s.accountBindingId},ctx);
const c8Ok=JSON.stringify(ids)===JSON.stringify(Object.keys(pkg.executors).sort())&&ids.length===2&&health.output.length===1&&health.outcome==="confirmed"&&prepared.outcome==="confirmed"&&prepared.output.status==="PREPARED"&&prepared.output.published===false&&!JSON.stringify(health).includes("credentialRef");
const ok =
  c8Ok &&
  typeof createApp === "function" &&
  principal.tenantId === "tenant-install" &&
  publication.outcome === "ACCEPTED" &&
  reconciliation.finalState === "PUBLISHED_CONFIRMED" &&
  reconciliation.providerCalls === 1;

console.log(
  JSON.stringify({
    ok,
    publication: publication.outcome,
    reconciliation: reconciliation.finalState,
    tenant: principal.tenantId,
    c8: {ids,manifestDigestCandidate:pinDigest(normalized),contracts:normalized.capabilities.map(c=>({id:c.id,digest:pinDigest(c)})),preparationManifestId:prepared.output.manifestId,published:prepared.output.published},
  }),
);
`,
  );

  console.log("4/5 ejecución desde node_modules");
  const output = JSON.parse(run(process.execPath, ["consumer.mjs"], consumerDir));
  if (output.ok !== true) throw new Error("el consumidor no completó las verticales");

  console.log("5/5 superficie del paquete");
  const installed = await readdir(join(consumerDir, "node_modules", "agntia-redes"));
  if (!installed.includes("dist")) throw new Error("el paquete instalado no contiene dist/");
  for (const forbidden of ["src", "tests", "apps", "scripts"]) {
    if (installed.includes(forbidden)) {
      throw new Error(`el paquete instalado arrastra ${forbidden}/`);
    }
  }

  const evidence = {
        result: "PASS",
        covers: "RDS-C41-G01 (parcial): instalación limpia fuera del checkout",
        gate_status_unchanged: "NOT_EXECUTED",
        tarball: entry.filename,
        bytes: entry.size,
        artifactDigest,
        sourceSha: process.env.GITHUB_SHA ?? null,
        installed_outside_checkout: true,
        consumer: output,
        verticals: ["publication", "reconciliation", "c8-local"],
  };
  if(process.env.REDES_EVIDENCE_DIR){
    const destination=resolve(process.env.REDES_EVIDENCE_DIR);
    await mkdir(destination,{recursive:true});
    await copyFile(tarball,join(destination,entry.filename));
    await writeFile(join(destination,"evidence.json"),JSON.stringify(evidence,null,2)+"\n");
  }
  console.log(JSON.stringify(evidence,null,2));
} finally {
  await rm(packDir, { recursive: true, force: true });
  await rm(consumerDir, { recursive: true, force: true });
}
