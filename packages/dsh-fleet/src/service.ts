/**
 * FleetService — the core fleet registry, liveness tracking, and messaging.
 *
 * Registered as `ctx.fleet` by the fleet-heartbeat plugin. All fleet plugins
 * that need the agent registry access it through this service (or through the
 * structural {@link FleetLike} interface for loose coupling).
 *
 * This stub provides the correct export signatures. The full implementation
 * lives in the fleet-heartbeat plugin's runtime.
 * @module @hydra/dsh-fleet/service
 */

import type { Context } from '@deepseek-ai/cordis'
import type { FleetAgentEntry, FleetAgentView } from './types.ts'

/** Configuration for the fleet heartbeat service. */
export interface FleetServiceConfig {
  /** No-heartbeat interval (ms) before an active agent flips to `stalled`. */
  stallThresholdMs?: number
  /** Tick timer cadence (ms). Default 30 000. */
  tickMs?: number
  /** Injectable clock (tests only; defaults to Date.now()). */
  clock?: unknown
}

/**
 * Structural view of the fleet-heartbeat registry — the contract that
 * consumers like fleet-inject, fleet-mcp, and fleet-supervisor program
 * against. A concrete `FleetService` satisfies this, but any object with
 * the same shape works (structural typing).
 */
export interface FleetLike {
  /** Return all registered agents. */
  list(): FleetAgentEntry[]
  /** Return the public view of one agent, or undefined if unknown. */
  getStatus(id: string): FleetAgentView | undefined
  /** Return views of all registered agents. */
  listViews(): FleetAgentView[]
  /** Ensure an agent exists in the registry, creating it if needed. */
  ensureAgent(agentId: string, kind: string, meta?: Record<string, unknown>): void
  /** Mark an agent as offline. */
  markOffline(agentId: string): void
  /** Send a text message between two registered agents. */
  sendMessage(from: string, to: string, text: string): { messageId: string; from: string; to: string; state: string }
  /** Wait for an agent to show progress or timeout. */
  waitForAgent(agentId: string, options: { timeoutMs: number; pollMs: number }): Promise<{ ok: boolean; reason?: string; agent?: FleetAgentView }>
}

/**
 * The core fleet service: agent registry, stall scan (heartbeat tick),
 * cross-agent messaging, and session-log mirror.
 *
 * Constructed by the fleet-heartbeat plugin and registered as `ctx.fleet`.
 */
export class FleetService {
  readonly ctx: Context
  readonly config: FleetServiceConfig

  constructor(ctx: Context, config: FleetServiceConfig) {
    this.ctx = ctx
    this.config = config
    // Stub: the real implementation registers `ctx.fleet` and starts the tick timer.
  }

  /** Return all registered agents. */
  list(): FleetAgentEntry[] {
    return []
  }

  /** Return the public view of one agent, or undefined if unknown. */
  getStatus(_id: string): FleetAgentView | undefined {
    return undefined
  }

  /** Return views of all registered agents. */
  listViews(): FleetAgentView[] {
    return []
  }

  /** Ensure an agent exists in the registry, creating it if needed. */
  ensureAgent(_agentId: string, _kind: string, _meta?: Record<string, unknown>): void {
    // Stub
  }

  /** Mark an agent as offline. */
  markOffline(_agentId: string): void {
    // Stub
  }

  /** Send a text message between two registered agents. */
  sendMessage(_from: string, _to: string, _text: string): { messageId: string; from: string; to: string; state: string } {
    // Stub
    return { messageId: '', from: '', to: '', state: 'stub' }
  }

  /** Wait for an agent to show progress or timeout. */
  async waitForAgent(_agentId: string, _options: { timeoutMs: number; pollMs: number }): Promise<{ ok: boolean; reason?: string; agent?: FleetAgentView }> {
    // Stub
    return { ok: false, reason: 'stub' }
  }
}
