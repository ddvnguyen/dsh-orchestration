## Overview & Problem Statement

This document defines the canonical, layered deployment architecture for customized **DeepSeek Harness (DSH)** lanes (`dsh-z`, `dsh-x`, and `dsh-v`).

### Why the Previous Setup Broke
Prior deployments across `dsh-z` and `dsh-x` drifted into two incompatible paths and produced repeatable failure modes:
1. **Split control plane:** The deploy workflow (`dsh-lane-deploy.yml`) and customization manifest (`deploy/dsh-customizations.json`) lived in `ddvnguyen/moct` (a cancelled project), the release script lived in `ddvnguyen/deepseek-harness`, and custom plugins lived in `ddvnguyen/dsh-orchestration`.
2. **Divergent fork builds:** `dsh-z` built from a heavy fork merge branch (`integration` on `0.2.2-rc.5`), while `dsh-x` was built manually from upstream tag `dsh-v0.2.3-alpha.4` + `patches/fork/0001-0002` + an uncommitted in-release hotfix (`fix-noauth-alpha4.sh`, producing `-dirty` builds that cannot be reproduced cleanly).
3. **Broken plugin UI & stale bundles:** Cutting `dependencies` in `profiles/web/package.json` without reconciling `dsh.profile.bundles` left 25+ orphan bundle entries throwing `cannot resolve profile bundle ...`. Mounting `@michengai/dsh-codex-ui` manually via `- insert:` in `cordis.patch.yml` instead of `dsh.profile.bundles` left Codex UI greyed out / "Not installed" in the UI.
4. **Version shadowing on upgrades:** Third-party plugins pulled conflicting transitive `@deepseek-ai/*` versions (duplicate `dsh-typert-protocol`) whenever `pnpm-workspace.yaml` lacked synced `@deepseek-ai/dsh-*` overrides for the deployed runtime version.
5. **Non-updatable custom plugins:** Local `file:/.../artifacts/*.tgz` specs cannot be updated from the DSH UI, and direct `node_modules` patches get wiped on UI plugin updates.

---

## Architecture Overview

```mermaid
flowchart TB
    subgraph Control["Control Plane: ddvnguyen/dsh-orchestration"]
        WF["Unified Deploy Workflow"]
        LM["Lane Manifests (lanes/z.yml, x.yml, v.yml)"]
        OV["Layer 2 Overlays (core.yml + feature/lane overlays)"]
        CP["Layer 3 Custom Plugins (@ddvnguyen/dsh-sidebar)"]
        PS["Optional 3p Patch Scripts (escape hatch)"]
    end

    subgraph Upstream["Layer 1: DSH Runtime (deepseek-ai / ddvnguyen/deepseek-harness)"]
        TAG["Upstream Release Tag (e.g. dsh-v0.2.3-alpha.X)"]
        FP["patches/fork/0001-allowWildcardHost + 0002-noAuth"]
        BR["Escalation Path: branch ddv-dsh (only if fork grows)"]
    end

    subgraph Registry["Layer 3 Distribution (server-00)"]
        VR["Local Verdaccio Registry\nloopback + tailnet 100.127.245.31"]
        NPM["Upstream npmjs.org (third-party plugins)"]
    end

    subgraph Lanes["Multi-Lane Fleet"]
        Z["dsh-z (server-00 :3180)\nDSH + MMX (@multica/dsh-plugin)"]
        X["dsh-x (server-00 :3181)\nDSH + MCP (Experimental)"]
        V["dsh-v (server-02)\nDSH + MCP (Stable)"]
    end

    WF --> TAG
    TAG --> FP
    CP -->|CI publishes semver| VR
    WF -->|build + rehearse + switch| Z
    WF -->|build + rehearse + switch| X
    WF -->|transfer tarball + rehearse + switch| V
    OV -->|--patch flags| Z
    OV -->|--patch flags| X
    OV -->|--patch flags| V
    VR -->|@ddvnguyen/* UI & deploy updates| Z
    VR -->|@ddvnguyen/* UI & deploy updates| X
    VR -->|@ddvnguyen/* over tailnet| V
    NPM -->|19 baseline + UI installs| Z
    NPM -->|19 baseline + UI installs| X
    NPM -->|19 baseline + UI installs| V
```

---

## Control Plane & Repository Ownership

| Repository | Responsibility | Lifecycle Rule |
| --- | --- | --- |
| **`ddvnguyen/dsh-orchestration`** | Single source of truth for DSH customization and deployment: unified deploy workflow, lane manifests (`lanes/{z,x,v}.yml`), Core + Feature `--patch` overlays, profile reconciler, custom plugins (`@ddvnguyen/dsh-sidebar`), optional third-party patch escape hatch, and `docs/deploy-architecture.md`. | Primary control plane. All future customization PRs land here. |
| **`ddvnguyen/deepseek-harness`** | Upstream fork mirror holding `patches/fork/*.patch`, `scripts/apply-fork-patches.sh`, and `scripts/deploy/dsh-deploy.sh` (or imported into `dsh-orchestration`). | Kept only while a DSH runtime fork is required. Uses upstream tag + minimal patch series by default; graduates to branch `ddv-dsh` only if fork edits outgrow minimal patches. |
| **`ddvnguyen/moct`** | Legacy location of `dsh-lane-deploy.yml` and `deploy/dsh-customizations.json`. | **Cancelled 2026-11-27** (Owner, 2026-12-02). Retained as the deploy-runner reference until the workflow fully lands in this repo (M-782); no new work here. |
| **`ddvnguyen/moct-dsh-team-room`** | Legacy team-room plugin. | **Archived.** Never deployed to `dsh-x`, `dsh-v`, or `dsh-z`. |

---

## The 4 Customization Layers

### Layer 1: Fork DSH (Runtime Build & Packaging)

**Why a minimal fork is still required:**
- `patches/fork/0001` (`fork.allowWildcardHost`) modifies `packages/bundle/web-app/src/startup.ts` and `packages/host/webserver/src/index.ts` so `--host 0.0.0.0` is accepted behind Cloudflare Tunnel / LAN.
- `patches/fork/0002` (`fork.noAuth`) modifies `packages/client/connection/src/{index,rpc-host}.ts` and `packages/host/authentication-token/src/index.ts` so trusted-Host requests skip launch tokens (Cloudflare Access / LAN is the auth fence).
- Both run in core startup before profile plugins load, so they cannot be implemented as DSH plugins.

**Build contract:**
1. **Default mode (minimal fork):** Each lane manifest pins an upstream tag (e.g. `dsh-v0.2.3-alpha.4`). The build checks out that tag cleanly and runs `scripts/apply-fork-patches.sh` (`git am --3way`). Any conflict fails the build loudly — **never** ship uncommitted `-dirty` hotfixes directly into a release tree.
2. **Escalation mode (`ddv-dsh` branch):** If future core modifications grow beyond a handful of small patches, create a dedicated long-lived branch `ddv-dsh` in `ddvnguyen/deepseek-harness` and point lane manifests at `ddv-dsh` commits/tags instead of applying mailbox patches at build time.
3. **Transferable release artifact:** The build produces a self-contained release directory + compressed tarball (`tar.zst`) with a release manifest recording `{ upstreamTag, forkRef, patchSeriesSha, dshVersion, builtAt }`. Local lanes (`dsh-z`, `dsh-x`) unpack directly into `/mnt/workspace/clouds/dsh-<lane>/releases/<id>`; remote lanes (`dsh-v` on `server-02`) receive the exact same tarball via SSH and extract into `/mnt/workspace/dsh-v/releases/<id>`.

---

### Layer 2: Patch DSH (Core vs Feature Overlays + Conditional 3p Patches)

Layer 2 strictly separates **deploy-owned configuration** from **Owner/UI-owned profile state**:

1. **Core Overlays (`overlays/core.yml`) — shared by ALL lanes:**
   - Passed via `--patch /.../overlays/core.yml` in every lane's systemd unit.
   - Enables the fork opt-in flags required on every lane:
     - `web-startup`: `fork.allowWildcardHost: true`
     - `connection`: `trustedHosts: !!js ctx.webStartup.trustedHosts`, `fork.noAuth: true`
2. **Feature & Lane Overlays (`overlays/features/*.yml`, `overlays/lane-<z|x|v>.yml`) — layered per lane:**
   - Passed via additional `--patch` flags in the lane unit (cleanly composable as new feature patches are added later):
     - `overlays/features/default-model-basalt.yml`: default provider `basalt`, model `qwen4-35b-a3b`.
     - `overlays/features/mcp-local.yml` (lane `x`): mounts `mcp-moct` (`http://100.127.245.31:8310/mcp`), `mcp-powercontext` (`http://127.0.0.1:8001/mcp/`), `mcp-plannotator` (`http://127.0.0.1:32891/mcp`), `mcp-searxng` (`http://100.108.233.103:3002/mcp`), and `mcp-gemini` (`http://100.127.245.31:8311/mcp`) **inside `preset-standard`** (host-scope MCP rows do not reach isolated agent presets).
     - `overlays/features/mcp-tailnet.yml` (lane `v` on `server-02`): same MCP servers pointed at `server-00` tailnet address (`100.127.245.31:<port>`).
     - `overlays/features/mmx.yml` (lane `z` only): configures `@multica/dsh-plugin` (`serverUrl`, `workspaceSlug`, `moctUrl`, secret token via env/file outside git).
     - `overlays/features/spill-policy.yml` (lanes `x` and `z`): overrides `@deepseek-ai/dsh-spill-policy` `maxInlineTokens` to `4000` (stricter than the upstream `12500` base bundle default) to cut mid-turn context bloat without modifying global upstream defaults. **Operational note (fail-open risk):** `spill-policy` fails open when `spillStore.saveText()` throws (`deepseek-harness/packages/spill/spill-policy/src/index.ts:L127-L130`), keeping full inline tool output in context; operators must monitor spill storage health, permissions, and free disk space on each lane.
3. **Owner UI Config (`data/home/profiles/web/cordis.patch.yml`) — 100% Owner/UI-owned:**
   - Deploys **never** overwrite `cordis.patch.yml`, so turning plugins on/off or changing UI settings in DSH survives every deploy.
   - Third-party plugins (especially `@michengai/dsh-codex-ui`) must **never** be manually mounted via `- insert:` in `cordis.patch.yml` — they belong in `dsh.profile.bundles` so DSH's Plugins UI can manage, toggle, and update them.
4. **Third-Party `node_modules` Patches (Conditional Escape Hatch):**
   - **Default policy:** Zero `node_modules` patching (behavior customizations belong in `@ddvnguyen/dsh-sidebar` or upstream PRs).
   - **Escape hatch:** Targeted patches for `dshmarket` or `@michengai/dsh-codex-ui` are permitted **only when genuinely required** (e.g., an unshipped upstream blocker). Every active escape-hatch patch must:
     - Use anchored, idempotent edits with a `--verify` check and an upstream-shipped self-skip marker (e.g. `servedAuthority` in `dshmarket`).
     - Be wired via a profile `postinstall` hook so Owner-triggered UI plugin updates automatically re-apply or cleanly skip without silent regression.

---

### Layer 3: Custom Built Plugins (`@ddvnguyen/*` via Local Verdaccio)

Local `file:/.../artifacts/*.tgz` dependencies cannot be updated through the DSH UI. To let the Owner update custom plugins in the UI privately without publishing to public npm:

1. **Active custom package scope:**
   - **Active now:** `@ddvnguyen/dsh-sidebar` (built from `ddvnguyen/dsh-orchestration`, already subsumes hiding IM Assistant).
   - **Retired:** `@ddvnguyen/dsh-side-menu`, `@ddvnguyen/dsh-hide-im-assistant`, and legacy `@ddvnguyen/moct-dsh-team-room`.
   - **Future additions** (e.g., `dsh-kb`): opt-in by adding an entry to the custom-plugins manifest in `dsh-orchestration`.
2. **Local Registry (Verdaccio on `server-00`):**
   - Runs as a supervised service (podman container or user systemd unit) on `server-00`, storing registry data on `/mnt/workspace/clouds/verdaccio` (never `/tmp` or root disk).
   - Listens on loopback + tailnet (`127.0.0.1:4873` and `100.127.245.31:4873`) so `dsh-z`, `dsh-x`, and remote `dsh-v` (`server-02`) can all pull and check for updates.
   - Each lane profile's `.npmrc` scopes `@ddvnguyen` exclusively to Verdaccio while keeping public npm for everything else:
     ```ini
     @ddvnguyen:registry=http://127.0.0.1:4873/
     # (on server-02 / dsh-v: http://100.127.245.31:4873/)
     ```
3. **Semver publishing:**
   - CI builds `@ddvnguyen/dsh-sidebar` against the target DSH types, stamps `build-info.json` (`commitSha`), bumps a monotonic semver (`0.1.<build-number>`), and publishes to Verdaccio.
   - Lane profiles declare `"@ddvnguyen/dsh-sidebar": "^0.1.0"` in `dependencies` and `"@ddvnguyen/dsh-sidebar"` in `dsh.profile.bundles`.
   - Result: both automated deploys (`pnpm update @ddvnguyen/dsh-sidebar`) and clicking **Update** inside the DSH UI resolve the newest version directly from Verdaccio.

---

### Layer 4: Preinstalled Plugins & UI Ownership

#### Approved Baseline Preinstalled Plugins (All Lanes)
Selected by Owner on 2026-12-07 (applies to `dsh-z`, `dsh-x`, `dsh-v`, and M-778):

| Category | Packages (19 third-party + 1 custom) |
| --- | --- |
| **Custom (`@ddvnguyen/*`)** | `@ddvnguyen/dsh-sidebar` *(via Verdaccio)* |
| **Core Market & Codex UI (6)** | `dshmarket`, `@michengai/dsh-codex-ui`, `@michengai/dsh-agency-agents`, `@michengai/dsh-skills-manager`, `@michengai/dsh-archive-manager`, `@michengai/dsh-automation` |
| **Agents & Providers (4)** | `@deepseek-ai/dsh-subagent-claude-code`, `@norman-else/dsh-claude`, `@opencode2dsh/dsh-plugin`, `dsh-connect-workbuddy` |
| **Context & Performance (3)** | `billion-context`, `dsh-context`, `dsh-unlag` |
| **Developer UI & Status (4)** | `@linxin666/dsh-client-ui-git-graph`, `@noob-stupid/dsh-plugin-console`, `@nagi-ovo/dsh-visualize`, `dsh-update-status` |
| **Mobile (2)** | `dsh-mobile-upgrade`, `dsh-web-mobile` |
| **Built-in DSH bundles** | `@deepseek-ai/dsh-base`, `@deepseek-ai/dsh-web-app`, `@deepseek-ai/dsh-experimental-plugin-market-bundle`, `@deepseek-ai/dsh-experimental-forge-bundle`, `@deepseek-ai/dsh-experimental-terminal-bundle`, `@deepseek-ai/dsh-experimental-tool-worktree`, `@deepseek-ai/dsh-experimental-session-search`, `@deepseek-ai/dsh-experimental-auto-review`, `@deepseek-ai/dsh-experimental-badge-skill-bundle`, `@deepseek-ai/dsh-experimental-ralph-bundle` |
| **Lane-specific additions** | Lane `z` only: `@multica/dsh-plugin` |

*(Excluded from baseline; remain installable on-demand via DSH UI: `dsh-opencode-go`, `dsh-router-codebuddy`, `dsh-rewind-plugin`, `dsh-plugin-subscriptions`, `dsh-workbuddy-connect`, and legacy unbundled packages.)*

#### Reconcile Algorithm (Baseline + Preserve Owner UI Actions)
On every deploy, the profile reconciler runs these deterministic steps before rehearsal boot:

```mermaid
flowchart LR
    A["1. Read target DSH version\nfrom built release"] --> B["2. Generate/Sync @deepseek-ai/*\noverrides in pnpm-workspace.yaml"]
    B --> C["3. Ensure 19 baseline + custom\nin dependencies (semver ^) & bundles"]
    C --> D["4. Prune orphan bundles\n(not built-in & not in deps)\nKeep extra UI-installed plugins"]
    D --> E["5. pnpm install\n+ verify 1 copy of dsh-typert-protocol"]
    E --> F["6. Rehearsal boot on free port\nwith scratch DSH_HOME"]
    F -->|Clean boot| G["7. Switch current symlink\n+ restart lane + smoke test"]
    F -->|3p plugin fails activation| H["Auto-quarantine failing 3p row\nlog in deploy report + re-rehearse"]
    H --> F
    F -->|Custom plugin / MCP / Core fails| I["ABORT deploy loudly\nprevious release stays live"]
```

Key invariants:
1. **Always enforce `@deepseek-ai/*` overrides:** Even if a lane's `pnpm-workspace.yaml` had no `overrides:` block (as `dsh-x` lacked today), the reconciler populates/updates all `@deepseek-ai/dsh-*` overrides to the exact runtime version being deployed. This prevents both deploy-time installs and future **UI-triggered plugin updates** from pulling stale `@deepseek-ai/*` copies that shadow the runtime and crash `plugin-manager`.
2. **Keep `dependencies` and `dsh.profile.bundles` strictly in sync:** Every baseline plugin (including `@michengai/dsh-codex-ui`) uses a semver range (`^`) in `dependencies` and appears in `dsh.profile.bundles`. Any non-built-in entry in `dsh.profile.bundles` whose package is not installed in `dependencies` is pruned automatically.
3. **Preserve Owner UI ownership:** Extra plugins installed via DSH UI, newer versions updated via UI, and `disabled: true/false` toggles in `cordis.patch.yml` are preserved across deploys.
4. **Auto-quarantine on rapid DSH bumps:** Because `dsh-x` and `dsh-v` track upstream DSH versions frequently, a third-party plugin may fail `engines.dsh` or Cordis activation on a brand-new alpha/rc. If rehearsal boot reports a third-party plugin activation failure (after overrides are synced), the deploy disables/quarantines only that third-party plugin row, records it clearly in the deploy summary, and re-runs rehearsal so the DSH upgrade still ships. Any failure in **core startup, `@ddvnguyen/dsh-sidebar`, or configured MCP servers** aborts the deploy.

---

## Multi-Lane Matrix (`z`, `x`)

Current since M-1220 (2026-12-27). Lane `v` is retired. Sections of this document that still mention `dsh-v` describe the earlier design.

| Dimension | `dsh-z` | `dsh-x` |
| --- | --- | --- |
| **Role** | DSH + MMX integration lane | **Experimental** daily/testing lane (DSH + MCP) |
| **Host & Runtime** | `server-01` Incus container `dsh-z`, user units `dsh-z` (loopback `:3182`) + `dsh-z-edge` (`:3180`) | `server-02` (Void Linux aarch64), `/mnt/workspace/dsh-x`, `:3181` |
| **Public URL** | `https://dsh-z.ddvnguyen.com` | `https://dsh-x.ddvnguyen.com` |
| **DSH Update Cadence** | Tracks compatible upstream release / rc | First to receive new upstream alpha/rc tags |
| **Feature Overlays** | `default-model-basalt` + `mmx` + `spill-policy` | `default-model-basalt` + `mcp-tailnet` + `spill-policy` |
| **Deploy** | By hand; the CI workflows still target server-00 | By hand |

---

## Backup, Rollback & Disk Hygiene Policy

- **Backup policy (Owner directive):** DSH lane data (`data/home`, chat history, caches) is **disposable** — do **not** run heavy state backups for `dsh-z`, `dsh-x`, or `dsh-v`. Only **MOCT memory** and **MMX** data require durable backups.
- **Instant rollback:** Keep the last `2` release directories (`KEEP_RELEASES=2`) and snapshot only the lightweight profile metadata files (`package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `cordis.patch.yml` — <1 MB) before modifying a profile. Switching `current` symlink back + `systemctl restart` rolls back in seconds.
- **Disk hygiene (Rule #1 & 2-tier logging):**
  - Never use `/tmp` or root disk (`/home/ddv`). Set `TMPDIR=/mnt/workspace/tmp` and pnpm store to `/mnt/workspace/cache/pnpm-store` in every deploy workflow and systemd unit.
  - Service logs follow the 2-tier policy (48h hot on SSD, cold on HDD; never store logs on NVMe `/mnt/workspace`).

---

## Architecture Decision Record (ADR) Summary

- **Context:** Frequent DSH upstream bumps and divergent manual deploys broke plugin visibility, shadowed runtime packages, prevented UI updates for custom plugins, and coupled DSH delivery to the cancelled `moct` repo.
- **Decision:** Consolidate DSH deploy control in `ddvnguyen/dsh-orchestration` with a 4-layer model: (1) upstream tag + minimal `0001`/`0002` patch series (branch `ddv-dsh` only if fork grows), (2) Core + Feature `--patch` overlays keeping `cordis.patch.yml` Owner-owned and third-party `node_modules` patches as a conditional escape hatch only, (3) local Verdaccio registry on `server-00` (loopback + tailnet) publishing `@ddvnguyen/dsh-sidebar`, and (4) 19-plugin baseline + reconcile with synced `@deepseek-ai/*` overrides, orphan-bundle pruning, and auto-quarantine on rehearsal failures across lanes `z` (MMX), `x` (experimental MCP), and `v` (stable MCP).
- **Alternatives Rejected:**
  - *Long-lived fork merge branch by default:* Unnecessary CI/merge burden for 5 patched source files; kept strictly as an escalation path (`ddv-dsh`).
  - *Local `.tgz` artifacts for custom plugins:* Incompatible with Owner-driven UI updates.
  - *Strict declarative profile reset on every deploy:* Clobbers Owner UI installs, updates, and plugin toggles.
  - *Fail-closed on any third-party plugin break:* Blocks rapid DSH alpha/rc upgrades whenever one community plugin lags behind upstream.
- **Consequences & Risks (Unverified Until Implemented):**
  - Requires running and securing Verdaccio on `server-00` (tailnet-only bind for remote access; publish token restricted to CI).
  - Auto-quarantine depends on reliably parsing DSH rehearsal boot logs for failing third-party plugin IDs; must be validated against both `0.2.2-rc.5` and `0.2.3-alpha.4` log formats during implementation.
  - Some of the 19 baseline third-party plugins may not yet support `0.2.3-alpha.4` (`engines.dsh` or Cordis inject changes) — auto-quarantine + explicit deploy reporting will surface which ones need upstream updates or compatibility exemptions during M-778.
  - `dsh-v` deployed to `server-02` (M-1006); no systemd, manual process management via `start-dsh-v.sh`/`stop-dsh-v.sh`.

