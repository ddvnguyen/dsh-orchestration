import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import * as R from "../scripts/profile-reconciler";
import * as yaml from "yaml";

function baseTmp(): string {
  const preferred = "/mnt/workspace/tmp";
  try { fs.mkdirSync(preferred, { recursive: true }); return preferred; } catch { return os.tmpdir(); }
}
function tmpdir(): string { return fs.mkdtempSync(path.join(baseTmp(), "recon-")); }
// Rule #1: never /tmp on this host; use workspace tmp when available, else OS tmpdir (CI).
function wtmp(): string { return fs.mkdtempSync(path.join(baseTmp(), "recon-")); }

let failures = 0;
function check(name: string, cond: boolean, detail?: string) {
  if (cond) console.log("PASS", name);
  else { failures++; console.error("FAIL", name, detail || ""); }
}

const manifest: R.Manifest = {
  custom: ["@ddvnguyen/dsh-sidebar"],
  thirdParty: ["billion-context", "dsh-context"],
  builtInBundles: ["@deepseek-ai/dsh-base"],
  laneExtras: { z: ["@multica/dsh-plugin"] },
};

// Test 1: syncOverrides creates overrides when none existed
{
  const dir = wtmp();
  const ws = path.join(dir, "pnpm-workspace.yaml");
  fs.writeFileSync(ws, "packages:\n  - .\n");
  R.syncOverrides(ws, "0.2.3-alpha.4", false);
  const doc = yaml.parse(fs.readFileSync(ws, "utf8")) as any;
  check("overrides created", !!doc.overrides && doc.overrides["@deepseek-ai/dsh-typert-protocol"] === "0.2.3-alpha.4");
  // preserved packages key
  check("packages preserved", Array.isArray(doc.packages));
}

// Test 2: ensureBaselineDeps adds missing
{
  const pkg: any = { dependencies: {} };
  R.ensureBaselineDeps(pkg, manifest, undefined, {});
  check("dep added billion-context", pkg.dependencies["billion-context"] !== undefined);
  check("dep added custom", pkg.dependencies["@ddvnguyen/dsh-sidebar"] !== undefined);
  // ^ prefix
  check("dep has ^", String(pkg.dependencies["billion-context"]).startsWith("^"));
}

// Test 3: reconcileBundles sync + prune orphan
{
  const pkg: any = { dependencies: { "billion-context": "^1.0.0", "orphan-pkg": "^1.0.0" }, dsh: { profile: { bundles: ["orphan-bundle", "billion-context"] } } };
  const { pruned } = R.reconcileBundles(pkg, manifest, undefined);
  check("bundle contains billion-context", pkg.dsh.profile.bundles.includes("billion-context"));
  check("builtin present", pkg.dsh.profile.bundles.includes("@deepseek-ai/dsh-base"));
  check("orphan bundle pruned", !pkg.dsh.profile.bundles.includes("orphan-bundle"));
  check("pruned list nonempty", pruned.length >= 1);
}

// Test 4: preserve extra UI plugin (in deps) stays in bundles
{
  const pkg: any = { dependencies: { "billion-context": "^1.0.0", "ui-extra": "^2.0.0" }, dsh: { profile: { bundles: ["ui-extra"] } } };
  R.reconcileBundles(pkg, manifest, undefined);
  check("ui-extra preserved", pkg.dsh.profile.bundles.includes("ui-extra"));
}

// Test 5: parseFailingPlugins
{
  const log = 'plugin billion-context failed to activate\ncannot resolve profile bundle "dsh-context"\nall good';
  const tp = new Set(manifest.thirdParty);
  const failing = R.parseFailingPlugins(log, tp);
  check("parsed billion-context", failing.includes("billion-context"));
  check("parsed dsh-context", failing.includes("dsh-context"));
}

// Test 6: quarantine removes from bundles and records
{
  const pkg: any = { dsh: { profile: { bundles: ["billion-context", "dsh-context"] }, quarantined: [] } };
  R.quarantine(pkg, ["billion-context"]);
  check("quarantined recorded", pkg.dsh.quarantined.includes("billion-context"));
  check("removed from bundles", !pkg.dsh.profile.bundles.includes("billion-context"));
  check("other remains", pkg.dsh.profile.bundles.includes("dsh-context"));
}

// Test 7: full reconcile dry-run writes nothing
{
  const dir = wtmp();
  const pkgPath = path.join(dir, "package.json");
  const wsPath = path.join(dir, "pnpm-workspace.yaml");
  fs.writeFileSync(pkgPath, JSON.stringify({ name: "p", dependencies: {}, dsh: { profile: { bundles: [] } } }, null, 2));
  fs.writeFileSync(wsPath, "packages:\n  - .\n");
  const beforePkg = fs.readFileSync(pkgPath, "utf8");
  R.reconcile({ profileDir: dir, version: "0.2.2-rc.5", manifest, dryRun: true });
  const afterPkg = fs.readFileSync(pkgPath, "utf8");
  check("dry-run no write", beforePkg === afterPkg);
}

// Test 8: full reconcile writes
{
  const dir = wtmp();
  const pkgPath = path.join(dir, "package.json");
  const wsPath = path.join(dir, "pnpm-workspace.yaml");
  fs.writeFileSync(pkgPath, JSON.stringify({ name: "p", dependencies: {}, dsh: { profile: { bundles: [] } } }, null, 2));
  fs.writeFileSync(wsPath, "packages:\n  - .\n");
  R.reconcile({ profileDir: dir, version: "0.2.2-rc.5", manifest, lane: "z", dryRun: false });
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  check("written dep present", pkg.dependencies["billion-context"] !== undefined);
  check("written bundle builtin", pkg.dsh.profile.bundles.includes("@deepseek-ai/dsh-base"));
  check("lane extra present", pkg.dsh.profile.bundles.includes("@multica/dsh-plugin"));
}

// Test 9: countTypertProtocol
{
  const dir = wtmp();
  const nm = path.join(dir, "node_modules");
  fs.mkdirSync(path.join(nm, "@deepseek-ai", "dsh-typert-protocol"), { recursive: true });
  fs.writeFileSync(path.join(nm, "@deepseek-ai", "dsh-typert-protocol", "package.json"), "{}");
  check("count 1", R.countTypertProtocol(nm) === 1);
}

// Test 10: ensurePeerDeps materialises @deepseek-ai peer deps from source (M-824)
{
  const dir = wtmp();
  const srcDir = path.join(dir, "src");
  const nmDir = path.join(dir, "node_modules");
  const srcPkgDir = path.join(srcDir, "packages", "client", "ui-sidebar-right");
  fs.mkdirSync(srcPkgDir, { recursive: true });
  fs.writeFileSync(path.join(srcPkgDir, "package.json"), JSON.stringify({ name: "@deepseek-ai/dsh-client-ui-sidebar-right", version: "0.2.2-rc.5" }));
  const pluginDir = path.join(nmDir, "@norman-else", "dsh-claude");
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.writeFileSync(path.join(pluginDir, "package.json"), JSON.stringify({ name: "@norman-else/dsh-claude", version: "0.1.67", peerDependencies: { "@deepseek-ai/dsh-client-ui-sidebar-right": ">=0.1.7-rc.2" } }));
  const pkg: any = { dependencies: {}, dsh: { profile: { bundles: [] } } };
  const added = R.ensurePeerDeps(pkg, srcDir, nmDir);
  check("peer materialised", added.includes("@deepseek-ai/dsh-client-ui-sidebar-right"));
  check("peer dep is link", String(pkg.dependencies["@deepseek-ai/dsh-client-ui-sidebar-right"]).startsWith("link:"));
}

// Test 11: MOCT_MEMORY_INJECT gates static memory MCP overlays (M-1348)
{
  check("memory inject disabled for false", R.isMemoryInjectDisabled({ MOCT_MEMORY_INJECT: "false" }));
  check("memory inject disabled for 0", R.isMemoryInjectDisabled({ MOCT_MEMORY_INJECT: "0" }));
  check("memory inject disabled for FALSE", R.isMemoryInjectDisabled({ MOCT_MEMORY_INJECT: " FALSE " }));
  check("memory inject enabled for true", !R.isMemoryInjectDisabled({ MOCT_MEMORY_INJECT: "true" }));
  check("memory inject enabled for unset", !R.isMemoryInjectDisabled({}));

  for (const overlay of ["overlays/features/mcp-local.yml", "overlays/features/mcp-tailnet.yml"]) {
    const doc = yaml.parse(fs.readFileSync(overlay, "utf8")) as { mcp: Array<{ name: string; url: string }> };
    const offEntries = R.filterMemoryMcpEntries(doc.mcp, { MOCT_MEMORY_INJECT: "false" });
    check(`${overlay} drops memory MCP when false`, !offEntries.some(e => e.name === "mcp-moct" || e.name === "mcp-powercontext"));
    check(`${overlay} keeps non-memory MCP when false`, offEntries.some(e => e.name === "mcp-plannotator") && offEntries.some(e => e.name === "mcp-searxng"));
    const onEntries = R.filterMemoryMcpEntries(doc.mcp, { MOCT_MEMORY_INJECT: "true" });
    check(`${overlay} keeps all MCP when true`, onEntries.length === doc.mcp.length);
    const unsetEntries = R.filterMemoryMcpEntries(doc.mcp, {});
    check(`${overlay} keeps all MCP when unset`, unsetEntries.length === doc.mcp.length);
  }

  const patchRaw = fs.readFileSync("customizations/codemode-preset/cordis.patch.yml", "utf8");
  const disabledLine = patchRaw.match(/id:\s*mcp-moct[\s\S]*?disabled:\s*!!js\s+(.+)/);
  check("codemode-preset mcp-moct has disabled !!js guard", !!disabledLine);
  if (disabledLine) {
    const fn = new Function("process", `return Boolean(${disabledLine[1]});`);
    check("codemode-preset mcp-moct disabled for false", fn({ env: { MOCT_MEMORY_INJECT: "false" } }) === true);
    check("codemode-preset mcp-moct disabled for 0", fn({ env: { MOCT_MEMORY_INJECT: "0" } }) === true);
    check("codemode-preset mcp-moct enabled for true", fn({ env: { MOCT_MEMORY_INJECT: "true" } }) === false);
    check("codemode-preset mcp-moct enabled for unset", fn({ env: {} }) === false);
  }
}

if (failures > 0) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log("\nAll reconciler tests passed.");
