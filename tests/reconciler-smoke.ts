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

// Test 11: MOCT_MEMORY_INJECT gates static memory MCP overlays directly via !!js (M-1348)
{
  const jsTag = {
    tag: "tag:yaml.org,2002:js",
    identify: () => false,
    resolve: (str: string) => ({ __js: str }),
  };
  const evalDisabled = (expr: unknown, env: Record<string, string | undefined>): boolean => {
    if (expr === undefined) return false;
    if (typeof expr === "boolean") return expr;
    if (expr && typeof expr === "object" && "__js" in expr) {
      const fn = new Function("process", `return Boolean(${(expr as { __js: string }).__js});`);
      return fn({ env });
    }
    throw new Error(`unexpected disabled value: ${JSON.stringify(expr)}`);
  };

  const memoryNames = new Set(["mcp-moct", "mcp-powercontext"]);
  for (const overlay of ["overlays/features/mcp-local.yml", "overlays/features/mcp-tailnet.yml"]) {
    const doc = yaml.parse(fs.readFileSync(overlay, "utf8"), { customTags: [jsTag] }) as {
      mcp: Array<{ name: string; url: string; disabled?: unknown }>;
    };
    const seenMemory = doc.mcp.filter((e) => memoryNames.has(e.name));
    check(`${overlay} declares memory MCP entries`, seenMemory.length === memoryNames.size);
    for (const entry of doc.mcp) {
      if (memoryNames.has(entry.name)) {
        check(`${overlay} ${entry.name} has !!js disabled guard`, !!(entry.disabled && typeof entry.disabled === "object" && "__js" in entry.disabled));
        check(`${overlay} ${entry.name} disabled for false`, evalDisabled(entry.disabled, { MOCT_MEMORY_INJECT: "false" }) === true);
        check(`${overlay} ${entry.name} disabled for 0`, evalDisabled(entry.disabled, { MOCT_MEMORY_INJECT: "0" }) === true);
        check(`${overlay} ${entry.name} disabled for FALSE`, evalDisabled(entry.disabled, { MOCT_MEMORY_INJECT: " FALSE " }) === true);
        check(`${overlay} ${entry.name} enabled for true`, evalDisabled(entry.disabled, { MOCT_MEMORY_INJECT: "true" }) === false);
        check(`${overlay} ${entry.name} enabled for unset`, evalDisabled(entry.disabled, {}) === false);
      } else {
        check(`${overlay} ${entry.name} stays enabled when false`, evalDisabled(entry.disabled, { MOCT_MEMORY_INJECT: "false" }) === false);
      }
    }
  }

  const patchRaw = fs.readFileSync("customizations/codemode-preset/cordis.patch.yml", "utf8");
  const patchDoc = yaml.parse(patchRaw, { customTags: [jsTag] }) as Array<{
    insert?: Array<{ config?: { plugins?: Array<{ id: string; disabled?: unknown }> } }>;
  }>;
  const plugins = patchDoc?.[0]?.insert?.[0]?.config?.plugins ?? [];
  const moctPlugin = plugins.find((p) => p.id === "mcp-moct");
  check("codemode-preset mcp-moct has disabled !!js guard", !!(moctPlugin?.disabled && typeof moctPlugin.disabled === "object" && "__js" in moctPlugin.disabled));
  if (moctPlugin) {
    check("codemode-preset mcp-moct disabled for false", evalDisabled(moctPlugin.disabled, { MOCT_MEMORY_INJECT: "false" }) === true);
    check("codemode-preset mcp-moct disabled for 0", evalDisabled(moctPlugin.disabled, { MOCT_MEMORY_INJECT: "0" }) === true);
    check("codemode-preset mcp-moct disabled for FALSE", evalDisabled(moctPlugin.disabled, { MOCT_MEMORY_INJECT: " FALSE " }) === true);
    check("codemode-preset mcp-moct enabled for true", evalDisabled(moctPlugin.disabled, { MOCT_MEMORY_INJECT: "true" }) === false);
    check("codemode-preset mcp-moct enabled for unset", evalDisabled(moctPlugin.disabled, {}) === false);
  }
}

if (failures > 0) { console.error(`\n${failures} failure(s)`); process.exit(1); }
console.log("\nAll reconciler tests passed.");

// Test 13: M-1398 Modulator overlay is opt-in (default OFF) and scoped to headless lanes
{
  const jsTag = {
    tag: "tag:yaml.org,2002:js",
    identify: () => false,
    resolve: (str: string) => ({ __js: str }),
  };
  const overlayPath = "overlays/features/modulator.yml";
  check("modulator overlay exists", fs.existsSync(overlayPath));
  const overlay = yaml.parse(fs.readFileSync(overlayPath, "utf8"), { customTags: [jsTag] }) as {
    name?: string;
    disabled?: unknown;
    modulator?: Record<string, any>;
  };
  check("modulator overlay name", overlay.name === "modulator");
  // Opt-in gate: disabled unless MODULATOR_ENABLED=1, so a lane that lists the
  // overlay but keeps the gate off stays off; a lane that opts in passes "1".
  const evalJs = (expr: unknown, env: Record<string, string | undefined>): boolean => {
    if (expr === undefined) return false;
    if (typeof expr === "boolean") return expr;
    if (expr && typeof expr === "object" && "__js" in expr) {
      const fn = new Function("process", `return Boolean(${(expr as { __js: string }).__js});`);
      return fn({ env });
    }
    throw new Error(`unexpected disabled value: ${JSON.stringify(expr)}`);
  };
  check("modulator overlay disabled by default", evalJs(overlay.disabled, { MODULATOR_ENABLED: undefined }) === true);
  check("modulator overlay disabled when empty", evalJs(overlay.disabled, { MODULATOR_ENABLED: "" }) === true);
  check("modulator overlay enabled for 1", evalJs(overlay.disabled, { MODULATOR_ENABLED: "1" }) === false);
  check("modulator overlay enabled for 1 only", evalJs(overlay.disabled, { MODULATOR_ENABLED: "1" }) === false);
  check("modulator overlay stays disabled for true", evalJs(overlay.disabled, { MODULATOR_ENABLED: "true" }) === true);
  check("modulator overlay stays disabled for yes", evalJs(overlay.disabled, { MODULATOR_ENABLED: "yes" }) === true);
  check("modulator overlay stays disabled for 0", evalJs(overlay.disabled, { MODULATOR_ENABLED: "0" }) === true);

  const m = overlay.modulator;
  check("modulator silent by default", m?.silent === true);
  check("modulator role is build (headless engineer only)", m?.role === "build");
  check("modulator contextWindow aligned to basalt 98304", m?.contextWindow === 98304);
  check("modulator offload path outside git checkouts", typeof m?.offStore === "string" && m.offStore.startsWith("/mnt/workspace/") && !/[\\/]git[\\/]/.test(m.offStore));
  check("modulator offload minBytes is 16 KiB", m?.offload?.minBytes === 16384);
  check("modulator stacks cover go+typescript-node", Array.isArray(m?.stacks) && m.stacks.includes("go") && m.stacks.includes("typescript-node"));
  check("modulator disables fresh-self-review", m?.guard?.maxSelfReview === 0);
  check("modulator edit mismatch does not block", m?.edit?.mismatchPolicy === "warn");
  check("modulator lane allowlist exists", Array.isArray(m?.lanes) && m.lanes.length > 0);
  check("modulator allowlist excludes web/ptc", !m?.lanes?.some((l: string) => l === "web" || l === "ptc"));
  check("modulator allowlist excludes orchestrator", !m?.lanes?.some((l: string) => l === "orchestrator" || l === "read-only"));

  // The overlay must be inert on every lane unless that lane opts in.
  for (const laneName of ["x", "z"]) {
    const laneDoc = yaml.parse(fs.readFileSync(`lanes/${laneName}.yml`, "utf8")) as { featureOverlays?: string[] };
    check(`lane ${laneName} does not enable modulator by default`, !(laneDoc.featureOverlays ?? []).includes("modulator"));
  }
}

if (failures > 0) { console.error(`\n${failures} failure(s)`); process.exit(1); }
