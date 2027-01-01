// Profile reconciler for DSH lanes (M-782).
// Syncs @deepseek-ai/* overrides, baseline plugins, bundles, pruning, quarantine.
import fs from "node:fs";
import path from "node:path";
import * as yaml from "yaml";

export interface Manifest {
  custom: string[];
  thirdParty: string[];
  builtInBundles: string[];
  laneExtras?: Record<string, string[]>;
}

export interface ReconcileOptions {
  profileDir: string;
  version: string;            // target DSH runtime version
  manifest: Manifest;
  lane?: string;
  nodeModulesDir?: string;    // for single-copy check
  sourceDir?: string;          // current release dir, for peer materialisation
  dryRun?: boolean;
  pluginVersions?: Record<string, string>; // optional per-plugin versions
  quarantineLog?: string;     // boot log text to parse for failing plugins
}

export const BASELINE_KEY = "baseline";

// Static memory MCP overlay entries gated by MOCT_MEMORY_INJECT (M-1348).
export const MOCT_MEMORY_INJECT_ENV = "MOCT_MEMORY_INJECT";
export const MEMORY_MCP_NAMES = new Set(["mcp-moct", "mcp-powercontext"]);

export function isMemoryInjectDisabled(env: Record<string, string | undefined> = process.env): boolean {
  const raw = (env[MOCT_MEMORY_INJECT_ENV] ?? "").trim().toLowerCase();
  return raw === "false" || raw === "0";
}

export function filterMemoryMcpEntries<T extends { name: string }>(
  entries: T[],
  env: Record<string, string | undefined> = process.env,
): T[] {
  if (!isMemoryInjectDisabled(env)) return entries;
  return entries.filter((entry) => !MEMORY_MCP_NAMES.has(entry.name));
}

export function readJson(p: string): any {
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

export function writeJson(p: string, obj: any, dryRun?: boolean) {
  if (dryRun) return;
  fs.writeFileSync(p, JSON.stringify(obj, null, 2) + "\n");
}

export function loadManifest(p: string): Manifest {
  return readJson(p) as Manifest;
}

export function baselinePluginNames(m: Manifest, lane?: string): string[] {
  const set = new Set<string>();
  for (const n of m.custom) set.add(n);
  for (const n of m.thirdParty) set.add(n);
  if (lane && m.laneExtras && m.laneExtras[lane]) {
    for (const n of m.laneExtras[lane]) set.add(n);
  }
  return [...set];
}

export function allBuiltin(m: Manifest): Set<string> {
  return new Set(m.builtInBundles);
}

export function findDeepseekPackages(sourceDir: string): string[] {
  const names = new Set<string>();
  const walk = (dir: string, depth: number) => {
    if (depth <= 0 || !fs.existsSync(dir)) return;
    let entries: string[] = [];
    try { entries = fs.readdirSync(dir); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e);
      let st: fs.Stats;
      try { st = fs.statSync(full); } catch { continue; }
      if (!st.isDirectory()) continue;
      const pj = path.join(full, "package.json");
      if (fs.existsSync(pj)) {
        try {
          const d = readJson(pj);
          if (typeof d?.name === "string" && d.name.startsWith("@deepseek-ai/")) names.add(d.name);
        } catch {}
      }
      walk(full, depth - 1);
    }
  };
  walk(sourceDir, 4);
  return [...names];
}

export function findPackageDir(sourceDir: string, pkgName: string): string | null {
  if (!sourceDir || !fs.existsSync(sourceDir)) return null;
  let found: string | null = null;
  const walk = (dir: string, depth: number) => {
    if (found || depth <= 0 || !fs.existsSync(dir)) return;
    let entries: string[] = [];
    try { entries = fs.readdirSync(dir); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e);
      let st: fs.Stats;
      try { st = fs.statSync(full); } catch { continue; }
      if (!st.isDirectory()) continue;
      const pj = path.join(full, "package.json");
      if (fs.existsSync(pj)) {
        try {
          const d = readJson(pj);
          if (d?.name === pkgName) { found = full; return; }
        } catch {}
      }
      walk(full, depth - 1);
      if (found) return;
    }
  };
  walk(sourceDir, 5);
  return found;
}

export function ensurePeerDeps(pkg: any, sourceDir?: string, nodeModulesDir?: string): string[] {
  const added: string[] = [];
  if (!sourceDir || !nodeModulesDir || !fs.existsSync(nodeModulesDir)) return added;
  if (!pkg.dependencies) pkg.dependencies = {};
  const peerNames = new Set<string>();
  const scan = (dir: string, depth: number) => {
    if (depth <= 0 || !fs.existsSync(dir)) return;
    let entries: string[] = [];
    try { entries = fs.readdirSync(dir); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e);
      let st: fs.Stats;
      try { st = fs.statSync(full); } catch { continue; }
      if (!st.isDirectory()) continue;
      if (e.startsWith("@")) {
        scan(full, 1);
        continue;
      }
      const pj = path.join(full, "package.json");
      if (fs.existsSync(pj)) {
        try {
          const d = readJson(pj);
          const peers = d?.peerDependencies || {};
          for (const p of Object.keys(peers)) {
            if (p.startsWith("@deepseek-ai/")) peerNames.add(p);
          }
        } catch {}
      }
    }
  };
  scan(nodeModulesDir, 2);

  for (const name of peerNames) {
    if (pkg.dependencies[name] !== undefined) continue;
    const dir = findPackageDir(sourceDir, name);
    if (!dir) continue;
    pkg.dependencies[name] = "link:" + dir;
    added.push(name);
  }
  return added;
}

export function syncOverrides(workspaceYamlPath: string, version: string, dryRun?: boolean, sourceDir?: string): { before: any; after: any } {
  let doc: any = {};
  if (fs.existsSync(workspaceYamlPath)) {
    const raw = fs.readFileSync(workspaceYamlPath, "utf8");
    doc = yaml.parse(raw) ?? {};
  }
  if (!doc || typeof doc !== "object") doc = {};
  if (!doc.overrides || typeof doc.overrides !== "object") doc.overrides = {};

  // Collect @deepseek-ai/dsh-* keys from existing overrides + a core set.
  const keys = new Set<string>(Object.keys(doc.overrides).filter(k => k.startsWith("@deepseek-ai/")));
  keys.add("@deepseek-ai/dsh-typert-protocol");
  // Seed the full @deepseek-ai override set from a source release so deploys
  // do not drop overrides that were removed from the profile (M-824).
  if (sourceDir) {
    for (const name of findDeepseekPackages(sourceDir)) {
      keys.add(name);
    }
  }

  for (const k of keys) {
    if (k.startsWith("@deepseek-ai/")) {
      doc.overrides[k] = version;
    }
  }
  // Ensure at least typert-protocol override exists.
  doc.overrides["@deepseek-ai/dsh-typert-protocol"] = version;

  if (!dryRun) {
    fs.writeFileSync(workspaceYamlPath, yaml.stringify(doc));
  }
  return { before: null, after: doc.overrides };
}

export function ensureBaselineDeps(pkg: any, manifest: Manifest, lane?: string, pluginVersions?: Record<string, string>) {
  if (!pkg.dependencies) pkg.dependencies = {};
  const names = baselinePluginNames(manifest, lane);
  for (const name of names) {
    if (pkg.dependencies[name] === undefined) {
      const v = (pluginVersions && pluginVersions[name]) ? pluginVersions[name] : "*";
      pkg.dependencies[name] = "^" + v.replace(/^\^/, "");
    }
  }
  // normalize: ensure ^ prefix
  for (const name of names) {
    const cur = pkg.dependencies[name];
    if (typeof cur === "string" && !cur.startsWith("^") && cur !== "*" && cur !== "latest") {
      pkg.dependencies[name] = "^" + cur;
    }
  }
}

export function reconcileBundles(pkg: any, manifest: Manifest, lane?: string) {
  if (!pkg.dsh) pkg.dsh = {};
  if (!pkg.dsh.profile) pkg.dsh.profile = {};
  if (!Array.isArray(pkg.dsh.profile.bundles)) pkg.dsh.profile.bundles = [];

  const builtins = allBuiltin(manifest);
  const baseline = new Set(baselinePluginNames(manifest, lane));
  const deps = new Set(Object.keys(pkg.dependencies || {}));

  const bundles: string[] = pkg.dsh.profile.bundles;
  const result: string[] = [];
  const seen = new Set<string>();

  // Keep builtins always.
  for (const b of manifest.builtInBundles) {
    if (!seen.has(b)) { result.push(b); seen.add(b); }
  }
  // Baseline plugins must be in bundles.
  for (const name of baselinePluginNames(manifest, lane)) {
    if (!seen.has(name)) { result.push(name); seen.add(name); }
  }
  // Preserve extra UI-installed plugins that are in dependencies and not orphan.
  for (const b of bundles) {
    if (seen.has(b)) continue;
    // prune orphan non-built-in bundles
    if (!builtins.has(b) && !deps.has(b)) continue;
    result.push(b); seen.add(b);
  }
  // Prune: drop any bundle not built-in, not baseline, not in deps.
  const pruned = bundles.filter(b => !result.includes(b));

  pkg.dsh.profile.bundles = result;
  return { pruned };
}

export function parseFailingPlugins(logText: string, thirdParty: Set<string>): string[] {
  const found = new Set<string>();
  // Match lines mentioning a plugin name failing activation.
  const lines = logText.split(/\n/);
  for (const line of lines) {
    const lower = line.toLowerCase();
    if (!/fail|activat|cannot resolve|did not activate|error/.test(lower)) continue;
    for (const name of thirdParty) {
      if (line.includes(name)) found.add(name);
    }
  }
  // Also match "cannot resolve profile bundle \"X\""
  const re = /cannot resolve profile bundle\s+"([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(logText)) !== null) {
    if (thirdParty.has(m[1])) found.add(m[1]);
  }
  return [...found];
}

export function quarantine(profilePkg: any, failing: string[]) {
  if (!profilePkg.dsh) profilePkg.dsh = {};
  if (!Array.isArray(profilePkg.dsh.quarantined)) profilePkg.dsh.quarantined = [];
  for (const name of failing) {
    if (!profilePkg.dsh.quarantined.includes(name)) profilePkg.dsh.quarantined.push(name);
    // remove from bundles
    if (Array.isArray(profilePkg.dsh?.profile?.bundles)) {
      profilePkg.dsh.profile.bundles = profilePkg.dsh.profile.bundles.filter((b: string) => b !== name);
    }
  }
}

export function countTypertProtocol(nodeModulesDir: string): number {
  if (!nodeModulesDir || !fs.existsSync(nodeModulesDir)) return 0;
  // Walk a couple levels for nested copies.
  let count = 0;
  const target = path.join("node_modules", "@deepseek-ai", "dsh-typert-protocol", "package.json");
  // direct
  if (fs.existsSync(path.join(nodeModulesDir, "@deepseek-ai", "dsh-typert-protocol", "package.json"))) count++;
  // nested under other packages
  const walk = (dir: string, depth: number) => {
    if (depth <= 0 || !fs.existsSync(dir)) return;
    let entries: string[] = [];
    try { entries = fs.readdirSync(dir); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e);
      try {
        const st = fs.statSync(full);
        if (!st.isDirectory()) continue;
      } catch { continue; }
      if (e === "node_modules") {
        const cand = path.join(full, "@deepseek-ai", "dsh-typert-protocol", "package.json");
        if (fs.existsSync(cand)) count++;
        walk(full, depth - 1);
      } else if (depth > 1) {
        walk(full, depth - 1);
      }
    }
  };
  walk(nodeModulesDir, 3);
  // Avoid double counting the direct top-level one if walk counted it; walk starts at nodeModulesDir and looks for node_modules children, so top-level not counted there. Add direct separately already.
  return count;
}

export function snapshotMetadata(profileDir: string, backupDir: string, dryRun?: boolean) {
  const files = ["package.json", "pnpm-workspace.yaml", "pnpm-lock.yaml", "cordis.patch.yml"];
  if (!dryRun) fs.mkdirSync(backupDir, { recursive: true });
  for (const f of files) {
    const src = path.join(profileDir, f);
    if (fs.existsSync(src)) {
      if (!dryRun) fs.copyFileSync(src, path.join(backupDir, f));
    }
  }
}

export function reconcile(opts: ReconcileOptions): { quarantined: string[]; pruned: string[] } {
  const profileDir = opts.profileDir;
  const pkgPath = path.join(profileDir, "package.json");
  const wsPath = path.join(profileDir, "pnpm-workspace.yaml");

  // snapshot
  const backupDir = path.join(profileDir, "..", "profile-metadata-backup");
  snapshotMetadata(profileDir, backupDir, opts.dryRun);

  // sync overrides
  syncOverrides(wsPath, opts.version, opts.dryRun, opts.sourceDir);

  const pkg = readJson(pkgPath);
  ensureBaselineDeps(pkg, opts.manifest, opts.lane, opts.pluginVersions);
  ensurePeerDeps(pkg, opts.sourceDir, opts.nodeModulesDir);
  const { pruned } = reconcileBundles(pkg, opts.manifest, opts.lane);

  let quarantined: string[] = [];
  if (opts.quarantineLog) {
    const tp = new Set(opts.manifest.thirdParty);
    const failing = parseFailingPlugins(opts.quarantineLog, tp);
    quarantine(pkg, failing);
    quarantined = failing;
  }

  if (!opts.dryRun) writeJson(pkgPath, pkg, opts.dryRun);

  // single copy check (warn only)
  if (opts.nodeModulesDir) {
    const c = countTypertProtocol(opts.nodeModulesDir);
    if (c > 1) {
      console.error(`WARNING: ${c} copies of @deepseek-ai/dsh-typert-protocol found in ${opts.nodeModulesDir}`);
    }
  }

  return { quarantined, pruned };
}

// CLI
function main() {
  const args = process.argv.slice(2);
  const get = (k: string) => {
    const i = args.indexOf(k);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const profileDir = get("--profile");
  const version = get("--version") || "0.0.0";
  const manifestPath = get("--manifest") || "manifests/baseline-plugins.json";
  const lane = get("--lane");
  const nodeModulesDir = get("--node-modules");
  const sourceDir = get("--source");
  const dryRun = args.includes("--dry-run");
  const logFile = get("--boot-log");
  if (!profileDir) {
    console.error("usage: profile-reconciler --profile <dir> --version <v> [--manifest <path>] [--lane <z|x|v>] [--dry-run] [--node-modules <dir>] [--source <dir>] [--boot-log <file>]");
    process.exit(2);
  }
  const manifest = loadManifest(manifestPath);
  const quarantineLog = logFile && fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8") : undefined;
  const res = reconcile({ profileDir, version, manifest, lane, nodeModulesDir, sourceDir, dryRun, quarantineLog });
  console.log(JSON.stringify({ dryRun, quarantined: res.quarantined, pruned: res.pruned }, null, 2));
}

const isMain = process.argv[1] && /profile-reconciler\.(ts|js|mjs)$/.test(process.argv[1]);
if (isMain) main();
