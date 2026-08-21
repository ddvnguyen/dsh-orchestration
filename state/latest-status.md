# Fleet status — 2026-08-18 (dsh-orchestration dogfooding)

## Fleet summary
- All 18 plugins migrated to dsh-orchestration
- Supervisor: systemd fleet-dsh.service from /mnt/WorkDisk/Workplace/dsh-orchestration
- Web UI: :3080, Board: :3090
- opencode-go provider: opencode.ai/zen/go/v1 (deepseek-v4-flash, mimo-v2.5, + 6 more)
- Compaction: thresholdRatio=0.4, retainRatio=0.20, maxTokens=30K (all fleet presets)

## Completed (prior sessions)
- [done] Q1 config-HMR verification
- [done] Q4 settings layout (right-side panel)
- [done] Q3 settings surface
- [done] E2E host-native suite
- [done] Leader preset implementation
- [done] Host-services migration (container → systemd)
- [done] V3 P0-P4.4 all plugins verified (20/20 suites)
- [done] Contract cleanup (0 Paseo refs, AGENTS.md 14K→4.3K)
- [done] dsh-orchestration repo setup + full plugin migration
- [done] settings.yaml opencode-go provider config
- [done] Compaction config in all fleet presets
- [done] §5.1 heartbeat & wake system documented
- [done] §14 status file binding

## Completed (this session)
- [done] fleet-schedule plugin — API-based heartbeat management
  - Files: plugins/fleet-schedule/src/index.ts + schedule-service.ts + schedule-store.ts
  - 7 agent tools: fleet_heartbeat_create/update/delete/list/pause/resume/run_once
  - Cron + interval cadence, disk persistence, 105 tests passing
  - Follow-up: add fleet-schedule to container/fleet-web.patch.yml for deployment
- [done] fleet-sidebar plugin — two sidebar icons + slide-out panels
  - Files: plugins/ui-fleet-sidebar/ (13 files)
  - Scheduler icon → heartbeat list/form panel
  - Orchestration icon → agents/teams/sessions/budgets/policy tabs
  - Backend API: /api/fleet/* routes verified 28/28
  - Follow-up: register client in DSH web host plugin manifest
- [done] DSH trajectory slot — minimal change (1 new file + 14 lines in 2 files)
  - New: packages/client/ui-trajectory/src/client/trajectory-context-slot.ts
  - Modified: TrajectoryView.tsx, index.ts
  - Zero upstream conflict surface
- [done] UI overrides plugin — FleetStatsLine, ContextSummaryRow, CSS hiding
  - Files: plugins/ui-fleet-ui-overrides/ (9 files)
  - FleetStatsLine: context size display replacing input/output tokens
  - FleetContextMeter: hover-open context ring with breakdown panel
  - ContextSummaryRow: sticky trajectory header
  - CSS: tab bar hidden, header slimmed
  - Slot priority: -1 (lowest wins)
  - Follow-up: register in DSH web host plugin manifest
- [done] UI overrides bug fixes — 4 tasks completed
  - Task 1: Context icon duplication fix (removed guard, proper inject pattern)
  - Task 2: Click-to-toggle trajectory view on context icon (FleetContextMeter now toggles view)
  - Task 3: Added Tools runtime to status line (LLM Xs · Tools Ys format, reduced padding)
  - Task 4: Fixed missing separator in trajectory ContextSummaryRow (index-based keys)
  - **NOTE:** Source files are in TWO locations — edits must be copied to DSH harness:
    - Source: `plugins/ui-fleet-ui-overrides/src/client/`
    - Build reads from: `external/deepseek-harness/packages/client/ui-fleet-ui-overrides/src/client/`
- [done] fleet-datasource plugin — scaffolded but has API issues
  - Files: plugins/fleet-datasource/src/index.ts + src/client/index.ts
  - Registered in fleet-web.patch.yml for both container variants
  - Issue: `defineTool` output schema format incorrect, plugin fails to load
  - Fix delegated: state/fleet-datasource-fix.md

## Completed (this session - continued)
- [done] Compaction config updated: thresholdRatio 0.4 to 0.8, retainRatio 0.20 to 0.3, maxTokens 30K to 46K (all 4 model policies)

## Blocked / hold
- [hold] fleet-intake — owner HOLD
- [hold] nostr-bridge — deferred

## Follow-ups
- fleet-sidebar + ui-overrides → register clients in DSH web host plugin manifest
- fleet-agent-provider Phase 2-4 (preset param, worktree lifecycle, background+wake)
- fleet-mcp cross-process ACP wiring (blocked on upstream DSH)
- fleet-datasource → fix API compatibility issues (see state/fleet-datasource-fix.md)

## Ready queue
- [queue] fleet-datasource fix — delegate to fresh agent
