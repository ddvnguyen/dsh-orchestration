/**
 * ScheduleService — API-based heartbeat management.
 *
 * Registered as `ctx.fleetSchedule` by the fleet-schedule plugin. Manages
 * the in-memory registry + `$DSH_HOME/fleet/schedules.json` persistence,
 * the tick timer (configurable cadence), and the fleet heartbeat tool surface
 * (create/update/delete/pause/resume/runOnce/list/getByAgent).
 *
 * This stub provides the correct export signature. The full implementation
 * lives in the fleet-schedule plugin's runtime.
 * @module @hydra/dsh-fleet/schedule-service
 */

import type { Context } from '@deepseek-ai/cordis'
import type { FleetClock, ScheduleCadence, ScheduleRecord } from './types.ts'

/** Configuration for the schedule service. */
export interface ScheduleServiceConfig {
  /** Directory holding schedules.json. Default `$DSH_HOME/fleet`. */
  dir: string
  /** Store file name. Default `schedules.json`. */
  file: string
  /** Tick timer cadence (ms). Default 1000. */
  tickMs: number
  /** Injectable clock (tests only). */
  clock?: FleetClock
}

/**
 * The schedule service: manages fleet heartbeats (scheduled prompt delivery).
 *
 * Constructed by the fleet-schedule plugin and registered as `ctx.fleetSchedule`.
 * Ownership is enforced: every mutation passes the caller's fleet id and the
 * service rejects operations from non-owners.
 */
export class ScheduleService {
  readonly ctx: Context
  readonly config: ScheduleServiceConfig

  constructor(ctx: Context, config: ScheduleServiceConfig) {
    this.ctx = ctx
    this.config = config
    // Stub: the real implementation registers `ctx.fleetSchedule` and starts the tick timer.
  }

  /** Create a new schedule. */
  create(_input: {
    prompt: string
    name?: string
    cadence: ScheduleCadence
    maxRuns?: number
    expiresInMs?: number
    target: { type: 'agent'; agentId: string }
  }, _actor: string): ScheduleRecord {
    // Stub
    throw new Error('ScheduleService.create is a stub')
  }

  /** Update an existing schedule. */
  update(_id: string, _actor: string, _patch: { name?: string | null; prompt?: string; cadence?: ScheduleCadence }): ScheduleRecord {
    // Stub
    throw new Error('ScheduleService.update is a stub')
  }

  /** Delete a schedule. */
  delete(_id: string, _actor: string): { id: string } {
    // Stub
    throw new Error('ScheduleService.delete is a stub')
  }

  /** List schedules, optionally filtered by agent. */
  list(_agentId?: string): ScheduleRecord[] {
    return []
  }

  /** Inspect a single schedule by id. */
  inspect(_id: string): ScheduleRecord | undefined {
    return undefined
  }

  /** Pause a schedule (stops firing until resumed). */
  pause(_id: string, _actor: string): ScheduleRecord {
    // Stub
    throw new Error('ScheduleService.pause is a stub')
  }

  /** Resume a paused schedule. */
  resume(_id: string, _actor: string): ScheduleRecord {
    // Stub
    throw new Error('ScheduleService.resume is a stub')
  }

  /** Execute a schedule's prompt immediately (does not shift the normal schedule). */
  runOnce(_id: string, _actor: string): ScheduleRecord {
    // Stub
    throw new Error('ScheduleService.runOnce is a stub')
  }

  /** Get all schedules for a given agent. */
  getByAgent(_agentId: string): ScheduleRecord[] {
    return []
  }
}
