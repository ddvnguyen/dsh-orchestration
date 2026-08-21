# Fleet job protocol — V3 Nexus (agent-teams + subagent-tools)

The V3 Nexus stack routes work through `@nanmicoder/dsh-agent-teams` (multi-role,
dependency-aware tasks with a live UI) and `dsh-subagent-tools` (single scoped
workers with per-call `model`/`persona`/`toolFilter` overrides). The lead runs in
the `nexus-lead` preset: **read-only, no-shell** — it plans and dispatches, never
implements (see `team/leader-contract.md` §0).

## Job = an agent-teams task (or a scoped subagent)

| Stage | V3 verb | Notes |
|-------|---------|-------|
| Request | `agent_teams_create_task` (title, objective, `owner`, `dependsOn`, `artifactContract{expectedResult, metric, passRange}`) | Acceptance model (§11): DONE is a measurement. |
| Claim | scheduler assigns to the `owner` member; or a `subagent()` call runs a scoped worker | REUSE before respawn; ctx > 200K → fresh agent. |
| Progress | `agent_teams_status` / `subagent` job status | The lead supervises event-driven, not by polling. |
| Result | worker reports `DELIVERABLE:` / `VERDICT:` / `ROOT_CAUSE:` | Idle without one = INCOMPLETE. |
| Acceptance | lead ZERO-TRUST verifies the measured result | PASS/FAIL = accept verdict. Deviation → re-measure or documented reconciliation. |
| Escalation | `agent_teams_send_message` / re-dispatch with a named owner + next action | Severity ladder P0 (urgent) / P1 (normal) / P2 (low). |

## Dispatch flow

```
owner ──► lead (nexus-lead, read-only)
   │         │
   │         ├─► agent_teams_create + add_member(provider/model) + create_task(artifactContract)
   │         │        └─► scheduler runs member ──► agent_teams_status shows progress
   │         │
   │         ├─► OR subagent(model="...", persona="@preset:...", toolFilter={deny:["write"]}) for a scoped task
   │         │        └─► job_output / monitor panel shows progress
   │         │
   │         └─► on result: ZERO-TRUST verify the measurement → PASS / FAIL
   │                  ├─ PASS  → mark [done] in state/latest-status.md (via nexus_housekeeping_write)
   │                  └─ FAIL  → re-dispatch with corrected brief + named owner
```

## How the lead sees it

- **agent-teams live UI** — team/member/task board with dependency graph.
- **dsh-subagent-monitor** — right-panel tree of running subagents (running/completed/failed),
  one-click jump into a child conversation.
- **`agent_teams_status`** — programmatic catch-up on a tick (never a full sweep).
- **Heartbeat** — `dsh-plugin-heartbeat` wakes the lead every 5 min; every 6th beat is the
  consult reminder (review `lessons/`, reconsider architecture).

## Acceptance gate (binding)

- Every task ships with `artifactContract { expectedResult, metric, passRange }` stated at
  create time. The lead accepts only on a measured result inside the pass range.
- The lead never relays a worker verdict — it verifies the measurement itself (or dispatches a
  scoped reviewer child and spot-checks, never re-derives).
- Worker GREEN ≠ clean tree: verify the committed/stopped state, not just the run status.

## Notes

- The `fleet-*` plugins (fleet-tasks, fleet-bus, fleet-board, fleet-policy) are DISABLED in
  this deployment (kept for future). Do NOT reference `fleet_*` / `task_create` / `claimWake` /
  `fleet/task-*` — those verbs are legacy. Use `agent_teams_*` and `subagent*` instead.
- The lead's only filesystem write is `nexus_housekeeping_write` (scoped to `state/**` +
  `SIGNED-CONTRACT*`). Implementation source is read-only by design.
