/**
 * Shared fleet types — the common vocabulary across all fleet plugins.
 *
 * Every fleet plugin imports these types via `../../../src/types.ts`.
 * They form the structural contract: the clock abstraction, the agent
 * registry entry/view, and the schedule data shapes.
 * @module @hydra/dsh-fleet/types
 */

/**
 * Shared clock contract (family convention: tests inject a fake clock).
 * Services that need time call `clock.now()` instead of `new Date()` so
 * tests can advance time deterministically.
 */
export interface FleetClock {
  /** Return the current time as a Date. */
  now(): Date
}

/**
 * A FleetClock backed by the real system clock.
 * The default clock used when no injectable clock is provided.
 */
export const systemClock: FleetClock = {
  now() {
    return new Date()
  },
}

/**
 * One entry in the fleet agent registry. The registry is the durable
 * source of truth for agent identity, liveness, and configuration.
 */
export interface FleetAgentEntry {
  /** Stable agent identifier (e.g. `lead`, `dev-1`, or a DSH session UUID). */
  readonly agentId: string
  /** Human-readable name. */
  name: string
  /** Free-form role (e.g. `lead`, `dev-1`, `qa`, `agent`). */
  role: string
  /** Liveness status: active, stalled, or offline. */
  status: 'active' | 'stalled' | 'offline'
  /** Agent kind: `dsh` (in-process), `acp`, `claude-code`, `external`. */
  kind: 'dsh' | 'acp' | 'claude-code' | 'external'
  /** Unix epoch ms of the last heartbeat received from this agent. */
  lastSeen: number
  /** Number of heartbeats received since registration. */
  heartbeatCount: number
  /** Whether the agent is enabled for wake delivery and claims. */
  enabled: boolean
  /** Unix epoch ms the agent was registered. */
  readonly createdAt: number
  /** Optional metadata bag (session id, label, onMessage hook, etc). */
  meta?: Record<string, unknown>
}

/**
 * The public "view" of a fleet agent — a projection of an entry that
 * is safe to expose over APIs, tools, and the board feed.
 */
export interface FleetAgentView {
  readonly id: string
  readonly kind: string
  readonly status: string
  readonly lastSeen: number
  readonly heartbeatCount: number
  readonly enabled: boolean
}

/**
 * How often a heartbeat (schedule) fires.
 * `every`: fixed interval in milliseconds.
 * `cron`: 5-field cron expression (minute hour dom month dow).
 */
export interface ScheduleCadence {
  type: 'every' | 'cron'
  everyMs?: number
  expression?: string
  timezone?: string
}

/** Lifecycle status of a schedule. */
export type ScheduleStatus = 'active' | 'paused' | 'completed'

/** One execution record in a schedule's run history. */
export interface ScheduleRunRecord {
  id: string
  scheduledFor: number
  startedAt: number
  status: 'running' | 'succeeded' | 'failed'
  agentId: string
  error: string | null
}

/**
 * One fleet schedule (heartbeat). Epoch-ms timestamps.
 * This is the canonical server-side schedule record.
 */
export interface ScheduleRecord {
  id: string
  name: string | null
  prompt: string
  cadence: ScheduleCadence
  target: { type: 'agent'; agentId: string }
  status: ScheduleStatus
  createdAt: number
  updatedAt: number
  nextRunAt: number | null
  lastRunAt: number | null
  pausedAt: number | null
  expiresAt: number | null
  maxRuns: number | null
  runCount: number
  runs: ScheduleRunRecord[]
}
